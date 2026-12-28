import { Component, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ModalRetiradaComponent } from '../modal-retirada/modal-retirada.component';
import { PainelSindicoComponent } from '../painel-sindico/painel-sindico.component';
import { PortafacilService } from '../../services/portafacil.service';
import { AgendaService } from '../../services/agenda.service';
import { Encomenda, ShiftReport } from '../../models';

@Component({
  selector: 'app-portaria',
  templateUrl: './portaria.component.html',
  styleUrls: ['./portaria.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule, ModalRetiradaComponent, PainelSindicoComponent],
})
export class PortariaComponent implements OnInit, OnDestroy {
  aba          = signal<'entregas' | 'historico' | 'sindico' | 'relatorios'>('entregas');
  modalChave   = signal<string | null>(null);
  editandoNome = signal(false);
  wppSalvoHint = signal(false);
  previewMsg   = signal('');
  novoNome     = '';

  almocoTimer = signal('00:00');
  private interval: ReturnType<typeof setInterval> | null = null;

  fBloco = 'A';
  fApto  = '';
  fWpp   = '';
  fDesc  = '';
  fQtd   = 1;
  fEntregador = '';

  encA = computed(() => this.pf.getEncomendasBloco('A'));
  encB = computed(() => this.pf.getEncomendasBloco('B'));
  relatorios = signal<ShiftReport[]>([]);
  dataRelatorios = this.hojeInput();
  buscandoRelatorios = signal(false);

  constructor(
    public pf: PortafacilService,
    private agenda: AgendaService
  ) {
    if (this.isSindico()) {
      this.aba.set('sindico');
    }
  }

  ngOnInit(): void {
    if (this.isSindico()) this.buscarRelatorios();
    this.interval = setInterval(() => {
      const alm = this.pf.almoco();
      if (!alm) return;
      const diff = Math.floor((Date.now() - alm.tsSaida.getTime()) / 1000);
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      this.almocoTimer.set(`${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`);
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.interval) clearInterval(this.interval);
  }

  cancelarAlmoco(): void {
    this.pf.cancelarAlmoco();
  }

  isSindico(): boolean {
    return this.pf.sessao()?.tipo === 'sindico';
  }

  onAptoChange(): void {
    const wppSalvo = this.pf.getWppSalvo(this.fBloco, this.fApto);
    if (wppSalvo && !this.fWpp) { this.fWpp = wppSalvo; }
    this.wppSalvoHint.set(!!wppSalvo);
    this.gerarPreview();
  }

  /**
   * Abre a agenda do telefone para selecionar um número.
   * No browser, mostra aviso. No app nativo, abre a agenda.
   */
  async selecionarDaAgenda(): Promise<void> {
    if (!this.agendaDisponivel()) {
      // Em browser, mostrar aviso
      this.pf.toast('📱 Para usar a agenda, instale o app mobile');
      console.log('ℹ️ Botão de agenda clicado em browser');
      return;
    }

    // Em app nativo, abrir agenda
    const telefone = await this.agenda.selecionarTelefone();
    if (telefone) {
      this.fWpp = this.pf.formatarTelefone(telefone);
      this.onAptoChange();
      this.pf.toast('✅ Número selecionado da agenda');
    } else {
      this.pf.toast('ℹ️ Número não selecionado');
    }
  }

  gerarPreview(): void {
    if (!this.fApto.trim()) { this.previewMsg.set(''); return; }
    const k   = this.pf.chave(this.fBloco, this.fApto);
    const enc = this.pf.encomendas().get(k);
    const desc = this.fDesc || 'Encomenda';
    const qtd  = this.fQtd  || 1;
    const s    = this.pf.sessao();

    if (enc) {
      this.previewMsg.set(this.pf.buildMsgNovaEntrega(enc, qtd, desc, this.fEntregador));
    } else {
      const fake: Encomenda = {
        id: '',
        condominio: s?.predioNome || this.pf.getNomeCondominio(),
        bloco: this.fBloco, apto: this.fApto, wpp: this.fWpp,
        quantidade: qtd, itens: [{ desc, qtd, ts: new Date() }],
        responsavelNome:  s?.substituto || s?.nome || '',
        responsavelCargo: s?.substituto ? null : (s?.cargo as string),
        eSubstituto: !!s?.substituto,
        ts: new Date(), status: 'pendente',
      };
      this.previewMsg.set(this.pf.buildMsgChegada(fake, this.fEntregador));
    }
  }

  registrar(): void {
    if (!this.fApto.trim()) { this.pf.toast('Informe o apartamento.'); return; }
    this.pf.registrarEncomenda(this.fBloco, this.fApto.trim(), this.fWpp, this.fDesc || 'Encomenda', this.fQtd || 1, this.fEntregador.trim());
    this.fApto = ''; this.fWpp = ''; this.fDesc = ''; this.fQtd = 1; this.fEntregador = '';
    this.previewMsg.set(''); this.wppSalvoHint.set(false);
  }

  abrirModal(chave: string): void {
    if (this.isSindico()) {
      this.pf.toast('Apenas o porteiro pode confirmar retirada.');
      return;
    }
    this.modalChave.set(chave);
  }

  onConfirmarRetirada(e: { chave: string; quemRetrou: string }): void {
    if (this.isSindico()) return;
    this.pf.confirmarRetirada(e.chave, e.quemRetrou);
    this.modalChave.set(null);
  }

  abrirEditarNome(): void {
    this.novoNome = this.pf.getNomeCondominio();
    this.editandoNome.set(true);
  }

  salvarNome(): void {
    if (this.novoNome.trim().length < 3) { this.pf.toast('Nome muito curto.'); return; }
    this.pf.atualizarNomeCondominio(this.novoNome.trim());
    this.editandoNome.set(false);
  }

  irParaAbaSindico(): void {
    this.aba.set('sindico');
  }

  async buscarRelatorios(): Promise<void> {
    this.buscandoRelatorios.set(true);
    try {
      const lista = await this.pf.buscarRelatoriosDoDia(this.parseData(this.dataRelatorios));
      this.relatorios.set(lista);
    } finally {
      this.buscandoRelatorios.set(false);
    }
  }

  baixarRelatorio(rel: ShiftReport): void {
    this.pf.baixarPdfRelatorio(rel);
  }

  formatarData(data: Date): string {
    return new Date(data).toLocaleString('pt-BR');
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

  /**
   * Retorna true se a agenda está disponível (apenas em app nativo).
   */
  agendaDisponivel(): boolean {
    return this.agenda.isDisponivel();
  }
}
