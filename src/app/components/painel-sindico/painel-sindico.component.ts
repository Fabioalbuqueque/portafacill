import { Component, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';
import { RelatorioPdfService } from '../../services/relatorio-pdf.service';
import { formatarDataBr } from '../../utils/plantao.util';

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

  resumoDia = computed(() =>
    this.pf.resumoDiaPlantoes(this.parseData(this.dataRelatorio), this.condominioSelecionado)
  );

  constructor(
    public pf: PortafacilService,
    private relatorioPdf: RelatorioPdfService
  ) {
    this.condominioSelecionado = this.pf.getNomeCondominio();
    if (!this.condominios().includes(this.condominioSelecionado)) {
      this.condominioSelecionado = this.condominios()[0] || '';
    }
    this.carregarCodigo();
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
    if (!ok) {
      this.pf.toast('Condomínio inválido ou já cadastrado.');
      return;
    }
    this.condominioSelecionado = this.novoCondominio.trim();
    this.novoCondominio = '';
    this.pf.toast('Condomínio cadastrado com sucesso!');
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
    if (!ok) {
      this.pf.toast('Nome inválido ou já cadastrado.');
      return;
    }
    this.novoPorteiro = '';
    this.pf.toast('Porteiro cadastrado com sucesso!');
  }

  removerPorteiro(nome: string): void {
    this.pf.removerPorteiro(nome, this.condominioSelecionado);
    this.pf.toast('Porteiro removido.');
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
