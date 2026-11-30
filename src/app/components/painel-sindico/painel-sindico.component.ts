import { Component, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';
import { RelatorioPdfService } from '../../services/relatorio-pdf.service';
import { formatarDataBr, ResumoDiaPlantoes } from '../../utils/plantao.util';

@Component({
  selector: 'app-painel-sindico',
  templateUrl: './painel-sindico.component.html',
  styleUrls: ['./painel-sindico.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class PainelSindicoComponent {
  editando = signal(false);
  novoNome = '';
  novoCondominio = '';
  condominioSelecionado = '';
  novoPorteiro = '';
  codigoLiberacaoAtual = signal('000000');
  dataRelatorio = this.hojeInput();

  /** Resumo completo: inclui eventos de dias anteriores (busca on-demand). */
  resumoDia = signal<ResumoDiaPlantoes>(null!);

  /** Indica se o resumo está sendo carregado do Firestore. */
  carregando = signal(false);

  constructor(
    public pf: PortafacilService,
    private relatorioPdf: RelatorioPdfService
  ) {
    this.condominioSelecionado = this.pf.getNomeCondominio();
    if (!this.condominios().includes(this.condominioSelecionado)) {
      this.condominioSelecionado = this.condominios()[0] || '';
    }
    this.carregarCodigo();

    // Recarrega o resumo quando a data ou o condomínio mudarem.
    effect(async () => {
      const data = this.parseData(this.dataRelatorio);
      await this.recarregarResumo(data);
    });
  }

  /** Busca o resumo completo (eventos de dias anteriores inclusos). */
  private async recarregarResumo(dataRef: Date): Promise<void> {
    this.carregando.set(true);
    try {
      const resumo = await this.pf.resumoDiaPlantoesCompleto(dataRef, this.condominioSelecionado);
      this.resumoDia.set(resumo);
    } finally {
      this.carregando.set(false);
    }
  }

  condominios(): string[] {
    return this.pf.listarCondominios();
  }

  salvar(): void {
    if (this.novoNome.trim().length < 3) { this.pf.toast('Nome muito curto.'); return; }
    this.pf.atualizarNomeCondominio(this.novoNome.trim());
    this.condominioSelecionado = this.novoNome.trim();
    this.editando.set(false);
  }

  adicionarCondominio(): void {
    const ok = this.pf.adicionarCondominio(this.novoCondominio);
    if (!ok) return;
    this.condominioSelecionado = this.novoCondominio.trim();
    this.novoCondominio = '';
    this.carregarCodigo();
  }

  onCondominioSelecionadoChange(): void {
    this.pf.selecionarCondominioAtivo(this.condominioSelecionado);
    this.carregarCodigo();
  }

  async carregarCodigo(): Promise<void> {
    const codigo = await this.pf.codigoLiberacao(this.condominioSelecionado);
    this.codigoLiberacaoAtual.set(codigo || '000000');
  }

  async copiarCodigo(): Promise<void> {
    const codigo = this.codigoLiberacaoAtual();
    if (!codigo || codigo === '000000') {
      this.pf.toast('Código não disponível.');
      return;
    }
    navigator.clipboard?.writeText(codigo);
    this.pf.toast('Código copiado!');
  }

  adicionarPorteiro(): void {
    const ok = this.pf.cadastrarPorteiro(this.novoPorteiro, this.condominioSelecionado);
    if (!ok) return;
    this.novoPorteiro = '';
  }

  removerPorteiro(nome: string): void {
    this.pf.removerPorteiro(nome, this.condominioSelecionado);
  }

  porteirosDoCondominio(): string[] {
    return this.pf.getPorteiros(this.condominioSelecionado);
  }

  private hojeInput(): string {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  private parseData(iso: string): Date {
    const [y, m, day] = iso.split('-').map(Number);
    return new Date(y, m - 1, day);
  }

  labelDataResumo(): string {
    return formatarDataBr(this.parseData(this.dataRelatorio));
  }

  baixarPdfResumo(): void {
    this.relatorioPdf.gerarResumoPlantao(this.resumoDia());
    this.pf.toast('PDF gerado com sucesso!');
  }
}
