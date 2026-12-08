import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import { ResumoDiaPlantoes, ResumoPlantao, formatarDataBr } from '../utils/plantao.util';
import { HistoricoItem, Cargo, Turno, ShiftReport } from '../models';

type LinhaFn = (texto: string, tamanho?: number, negrito?: boolean) => void;
type TituloFn = (texto: string, tamanho?: number) => void;

@Injectable({ providedIn: 'root' })
export class RelatorioPdfService {
  gerarResumoPlantao(resumo: ResumoDiaPlantoes): void {
    const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const margin = 14;
    const pageW = doc.internal.pageSize.getWidth();
    const maxW = pageW - margin * 2;
    let y = 18;

    const novaPaginaSePreciso = (altura: number) => {
      const pageH = doc.internal.pageSize.getHeight();
      if (y + altura > pageH - margin) {
        doc.addPage();
        y = margin;
      }
    };

    const titulo: TituloFn = (texto, tamanho = 14) => {
      novaPaginaSePreciso(tamanho + 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(tamanho);
      doc.text(texto, margin, y);
      y += tamanho * 0.45 + 6;
    };

    const linha: LinhaFn = (texto, tamanho = 10, negrito = false) => {
      doc.setFont('helvetica', negrito ? 'bold' : 'normal');
      doc.setFontSize(tamanho);
      const linhas = doc.splitTextToSize(texto, maxW) as string[];
      const altura = linhas.length * (tamanho * 0.42) + 2;
      novaPaginaSePreciso(altura);
      doc.text(linhas, margin, y);
      y += altura;
    };

    titulo('PortaFácil — Resumo do dia', 16);
    linha(`Condomínio: ${resumo.condominio}`);
    linha(`Data: ${formatarDataBr(resumo.data)}`);
    linha(`Gerado em: ${new Date().toLocaleString('pt-BR')}`);
    y += 2;
    linha(
      `Pendentes no momento do relatório: ${resumo.pendentesAptos} apto(s), ${resumo.pendentesItens} item(ns)`
    );
    y += 4;

    this.secaoPlantao(resumo.diurno, 'Plantão Diurno (07h – 19h)', titulo, linha);
    y += 4;
    this.secaoPlantao(resumo.noturno, 'Plantão Noturno (19h – 07h)', titulo, linha);

    const slug =
      resumo.condominio
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'condominio';

    doc.save(`resumo-${slug}-${formatarDataBr(resumo.data).replace(/\//g, '-')}.pdf`);
  }

  private secaoPlantao(
    plantao: ResumoPlantao,
    tituloSecao: string,
    titulo: TituloFn,
    linha: LinhaFn
  ): void {
    titulo(tituloSecao, 12);
    linha(
      `Chegadas: ${plantao.chegadas}   |   Retiradas: ${plantao.retiradas}   |   Total: ${plantao.eventos.length}`
    );

    if (!plantao.eventos.length) {
      linha('Nenhum registro neste plantão.');
      return;
    }

    for (const ev of plantao.eventos) {
      const hora = ev.ts.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const tipo = ev.tipo === 'chegada' ? 'Chegada' : 'Retirada';
      linha(`${hora} · Bloco ${ev.bloco} · Apto ${ev.apto} · ${tipo}`, 10, true);
      linha(ev.msg, 9);
    }
  }

  /**
   * Gera PDF de relatório de turno específico para download
   * Retorna como blob para ser salvo em Firebase Storage
   */
  async gerarRelatorioPdfTurno(
    shiftReport: ShiftReport,
    historicoDia: HistoricoItem[]
  ): Promise<Blob> {
    const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const margin = 14;
    const pageW = doc.internal.pageSize.getWidth();
    const maxW = pageW - margin * 2;
    let y = 18;

    const novaPaginaSePreciso = (altura: number) => {
      const pageH = doc.internal.pageSize.getHeight();
      if (y + altura > pageH - margin) {
        doc.addPage();
        y = margin;
      }
    };

    const titulo = (texto: string, tamanho = 14) => {
      novaPaginaSePreciso(tamanho + 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(tamanho);
      doc.text(texto, margin, y);
      y += tamanho * 0.45 + 6;
    };

    const linha = (texto: string, tamanho = 10, negrito = false) => {
      doc.setFont('helvetica', negrito ? 'bold' : 'normal');
      doc.setFontSize(tamanho);
      const linhas = doc.splitTextToSize(texto, maxW) as string[];
      const altura = linhas.length * (tamanho * 0.42) + 2;
      novaPaginaSePreciso(altura);
      doc.text(linhas, margin, y);
      y += altura;
    };

    // Header
    titulo('PortaFácil — Relatório de Turno', 16);
    linha(`Condomínio: ${shiftReport.condominio}`);
    linha(`Porteiro: ${shiftReport.porteirNome} (${shiftReport.cargoPorteiro})`);
    linha(`Turno: ${shiftReport.turnoPorteiro === 'diurno' ? 'Diurno (07h–19h)' : 'Noturno (19h–07h)'}`);
    linha(`Entrada: ${shiftReport.tsEntrada.toLocaleString('pt-BR')}`);
    linha(`Saída: ${shiftReport.tsSaida.toLocaleString('pt-BR')}`);
    y += 2;
    linha(`Chegadas: ${shiftReport.totalChegadas}   |   Retiradas: ${shiftReport.totalRetiradas}`);
    y += 4;

    // Histórico
    titulo('Movimentações', 12);
    if (!historicoDia.length) {
      linha('Nenhum registro neste turno.');
    } else {
      for (const h of historicoDia) {
        const hora = h.ts.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const tipo = h.tipo === 'chegada' ? '📦 Chegada' : '✅ Retirada';
        linha(`${hora} · Bloco ${h.bloco} · Apto ${h.apto} · ${tipo}`, 10, true);
        linha(h.msg, 9);
      }
    }

    // Rodapé
    y = doc.internal.pageSize.getHeight() - 15;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(
      `Gerado em ${new Date().toLocaleString('pt-BR')} | PortaFácil`,
      margin,
      y
    );

    return doc.output('blob');
  }

  /**
   * Gera PDF simples para troca de plantão (almoço ou turno)
   * Retorna como blob para ser salvo em Firebase Storage
   */
  async gerarRelatorioPdfTrocaPlantao(
    shiftReport: ShiftReport,
    nomeSubstituto: string,
    isAlmoco: boolean
  ): Promise<Blob> {
    const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const margin = 14;
    let y = 18;

    const linha = (texto: string, tamanho = 10, negrito = false) => {
      doc.setFont('helvetica', negrito ? 'bold' : 'normal');
      doc.setFontSize(tamanho);
      const linhas = doc.splitTextToSize(texto, doc.internal.pageSize.getWidth() - margin * 2) as string[];
      const altura = linhas.length * (tamanho * 0.42) + 2;
      doc.text(linhas, margin, y);
      y += altura;
    };

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`PortaFácil — ${isAlmoco ? 'Almoço' : 'Troca de Plantão'}`, margin, y);
    y += 22;

    linha(`Condomínio: ${shiftReport.condominio}`);
    linha(`Porteiro ${isAlmoco ? 'em almoço' : 'substituído'}: ${shiftReport.porteirNome} (${shiftReport.cargoPorteiro})`);
    linha(`Substituto: ${nomeSubstituto}`);
    linha(`Turno: ${shiftReport.turnoPorteiro === 'diurno' ? 'Diurno (07h–19h)' : 'Noturno (19h–07h)'}`);
    linha(`Entrada: ${shiftReport.tsEntrada.toLocaleString('pt-BR')}`);
    linha(`Saída (${isAlmoco ? 'almoço' : 'troca'}): ${shiftReport.tsSaida.toLocaleString('pt-BR')}`);
    y += 4;

    linha('Resumo do plantão:', 12, true);
    linha(`  Chegadas: ${shiftReport.totalChegadas}   |   Retiradas: ${shiftReport.totalRetiradas}`);

    // Rodapé
    y = doc.internal.pageSize.getHeight() - 15;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(
      `Gerado em ${new Date().toLocaleString('pt-BR')} | PortaFácil`,
      margin,
      y
    );

    return doc.output('blob');
  }

}
