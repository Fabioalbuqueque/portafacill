import { Injectable, signal, computed, effect } from '@angular/core';
import { Sessao, Encomenda, HistoricoItem, Almoco, Cargo, Turno, ItemEntrega } from '../models';

@Injectable({ providedIn: 'root' })
export class PortafacilService {

  sessao   = signal<Sessao | null>(null);
  tela     = signal<'login' | 'lock' | 'app'>('login');
  toastMsg = signal<string>('');

  private _encomendas = signal<Map<string, Encomenda>>(new Map());
  private _historico  = signal<HistoricoItem[]>([]);
  private _moradores  = signal<Map<string, string>>(new Map());
  private _almoco     = signal<Almoco | null>(null);

  encomendas = computed(() => this._encomendas());
  historico  = computed(() => this._historico());
  almoco     = computed(() => this._almoco());

  stats = computed(() => ({
    totalApts:  this._encomendas().size,
    totalItens: Array.from(this._encomendas().values()).reduce((s, e) => s + e.quantidade, 0),
    retirados:  this._historico().filter(h => h.tipo === 'retirada').length,
  }));

  constructor() {
    this.loadStorage();
    this.syncStorage();
  }

  // ── LOCAL STORAGE ─────────────────────────────────────────────
  private loadStorage() {
    const enc = localStorage.getItem('pf-encomendas');
    const hist = localStorage.getItem('pf-historico');
    const sessao = localStorage.getItem('pf-sessao');
const tela   = localStorage.getItem('pf-tela');

    if (enc) {
      this._encomendas.set(new Map(JSON.parse(enc)));
    }

    if (hist) {
      this._historico.set(JSON.parse(hist));
    }
    if (sessao) {
  this.sessao.set(JSON.parse(sessao));
}

if (tela) {
  this.tela.set(tela as any);
}
  }

  private syncStorage() {
    effect(() => {
      const enc = [...this._encomendas().entries()];
      localStorage.setItem('pf-encomendas', JSON.stringify(enc));
    });

    effect(() => {
      localStorage.setItem('pf-historico', JSON.stringify(this._historico()));
    });

    effect(() => {
  localStorage.setItem('pf-sessao', JSON.stringify(this.sessao()));
});

effect(() => {
  localStorage.setItem('pf-tela', this.tela());
});
  }

  // ── WHATSAPP ─────────────────────────────────────────────────
  abrirWhatsApp(numero: string, mensagem: string) {
    if (!numero) return;

    const numLimpo = numero.replace(/\D/g, '');
    const url = `https://wa.me/55${numLimpo}?text=${encodeURIComponent(mensagem)}`;
    window.open(url, '_blank');
  }

  // ── Auth ─────────────────────────────────────────────────────
  logarPorteiro(nome: string, cargo: Cargo, turno: Turno): void {
    const predioNome = localStorage.getItem('pf-nome') || 'Condomínio Harmonia';
    this.sessao.set({ tipo: 'porteiro', nome, cargo, turno, predioId: 'predio-1', predioNome });
    this.tela.set('app');
  }

  logarSindico(senha: string): boolean {
    if (senha !== '1234') return false;
    const predioNome = localStorage.getItem('pf-nome') || 'Condomínio Harmonia';
    this.sessao.set({ tipo: 'sindico', nome: 'Síndico', cargo: 'Síndico', predioId: 'predio-1', predioNome });
    this.tela.set('app');
    return true;
  }

  sair(): void {
    this.sessao.set(null);
    this.tela.set('login');
    this._almoco.set(null);
  }

  // ── Condomínio ───────────────────────────────────────────────
  getNomeCondominio(): string {
    return localStorage.getItem('pf-nome') || 'Condomínio Harmonia';
  }

  atualizarNomeCondominio(nome: string): void {
    localStorage.setItem('pf-nome', nome);
    const s = this.sessao();
    if (s) this.sessao.set({ ...s, predioNome: nome });
    this.toast(`Nome atualizado para "${nome}"!`);
  }

  // ── Almoço ───────────────────────────────────────────────────
  iniciarAlmoco(): void {
    const s = this.sessao();
    if (!s) return;
    this._almoco.set({ id: Date.now().toString(), titularNome: s.nome, substituto: '', tsSaida: new Date() });
    this.tela.set('lock');
  }

  assumirPortaria(nomeSubstituto: string): void {
    const alm = this._almoco();
    if (!alm) return;
    this._almoco.set({ ...alm, substituto: nomeSubstituto });
    const s = this.sessao();
    if (s) this.sessao.set({ ...s, substituto: nomeSubstituto });
    this.tela.set('app');
    this.toast(`${nomeSubstituto} assumiu a portaria!`);
  }

  // ── WhatsApp MSG ─────────────────────────────────────────────
  private saudacao(): string {
    const h = new Date().getHours();
    if (h >= 5  && h < 12) return 'Bom dia';
    if (h >= 12 && h < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  private linhaResp(eSubstituto: boolean, nome: string, cargo: string | null): string {
    return eSubstituto
      ? `👤 *Responsável na portaria:* ${nome}`
      : `👤 *${cargo} de plantão:* ${nome}`;
  }

  buildMsgChegada(enc: Encomenda): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';
    return (
      `📦 *${this.saudacao()}!! Nova Entrega na Portaria!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `📋 *Item:* ${enc.itens[enc.itens.length - 1].desc}\n` +
      `🏢 *Bloco:* ${enc.bloco}\n` +
      `📦 *Quantidade:* ${enc.quantidade}\n` +
      `🕐 *Data/Hora:* ${new Date(enc.ts).toLocaleString('pt-BR')}\n` +
      `${this.linhaResp(enc.eSubstituto, enc.responsavelNome, enc.responsavelCargo)}\n\n` +
      `✅ Sua entrega foi registrada com sucesso!`
    );
  }

  buildMsgNovaEntrega(enc: Encomenda, novaQtd: number, novoDesc: string): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';
    const total = enc.quantidade + novaQtd;

    return (
      `📦 *${this.saudacao()}!! Nova Entrega na Portaria!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `📋 *Item:* ${novoDesc}\n` +
      `🏢 *Bloco:* ${enc.bloco}\n` +
      `📦 *Quantidade adicionada:* ${novaQtd}\n` +
      `📦 *Total de itens aguardando:* ${total}\n` +
      `🕐 *Data/Hora:* ${new Date().toLocaleString('pt-BR')}\n` +
      `${this.linhaResp(enc.eSubstituto, enc.responsavelNome, enc.responsavelCargo)}\n\n` +
      `✅ Sua entrega foi registrada com sucesso!`
    );
  }

  buildMsgRetirada(enc: Encomenda, quemRetrou: string): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';
    return (
      `✅ *${this.saudacao()}!! Entrega Retirada!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `🏢 *Bloco:* ${enc.bloco} · *Apto:* ${enc.apto}\n` +
      `📦 *Total de itens retirados:* ${enc.quantidade}\n` +
      `🕐 *Retirada em:* ${new Date().toLocaleString('pt-BR')}\n` +
      `🙋 *Retirado por:* ${quemRetrou}\n\n` +
      `📬 Entrega concluída com sucesso!\n_Obrigado e até a próxima!_`
    );
  }

  // ── Encomendas ───────────────────────────────────────────────
  chave(bloco: string, apto: string): string {
    return `${bloco}-${apto.trim()}`;
  }

  getWppSalvo(bloco: string, apto: string): string {
    return this._moradores().get(this.chave(bloco, apto)) || '';
  }

  registrarEncomenda(bloco: string, apto: string, wpp: string, desc: string, qtd: number): void {
    const s = this.sessao();
    if (!s) return;

    const k    = this.chave(bloco, apto);
    const map  = new Map(this._encomendas());
    const hist = [...this._historico()];

    if (wpp) {
      const mor = new Map(this._moradores());
      mor.set(k, wpp);
      this._moradores.set(mor);
    }

    const eSubstituto      = !!s.substituto;
    const responsavelNome  = eSubstituto ? s.substituto! : s.nome;
    const responsavelCargo = eSubstituto ? null : s.cargo as string;

    let msg: string;

    if (map.has(k)) {
      const enc = map.get(k)!;
      msg = this.buildMsgNovaEntrega(enc, qtd, desc);

      const novoItem: ItemEntrega = { desc, qtd, ts: new Date() };

      map.set(k, {
        ...enc,
        quantidade: enc.quantidade + qtd,
        itens: [...enc.itens, novoItem]
      });

    } else {
      const novaEnc: Encomenda = {
        id: k, bloco, apto,
        wpp: wpp || this.getWppSalvo(bloco, apto),
        quantidade: qtd,
        itens: [{ desc, qtd, ts: new Date() }],
        responsavelNome, responsavelCargo, eSubstituto,
        ts: new Date(), status: 'pendente',
      };

      map.set(k, novaEnc);
      msg = this.buildMsgChegada(novaEnc);
    }

    hist.unshift({ bloco, apto, wpp, msg, ts: new Date(), tipo: 'chegada' });

    this._encomendas.set(map);
    this._historico.set(hist);

    // ENVIO WHATSAPP
    if (wpp) {
      this.abrirWhatsApp(wpp, msg);
    }

    this.toast(`Encomenda registrada com sucesso!`);
  }

  confirmarRetirada(chave: string, quemRetrou: string): void {
    const map = new Map(this._encomendas());
    const enc = map.get(chave);
    if (!enc) return;

    const msg  = this.buildMsgRetirada(enc, quemRetrou);
    const hist = [...this._historico()];

    hist.unshift({ bloco: enc.bloco, apto: enc.apto, wpp: enc.wpp, msg, ts: new Date(), tipo: 'retirada' });

    map.delete(chave);

    this._encomendas.set(map);
    this._historico.set(hist);

    // ENVIO WHATSAPP
    if (enc.wpp) {
      this.abrirWhatsApp(enc.wpp, msg);
    }

    this.toast(`✅ Retirada confirmada!`);
  }

  getEncomendasBloco(bloco: string): Encomenda[] {
    return Array.from(this._encomendas().values()).filter(e => e.bloco === bloco);
  }

  toast(msg: string): void {
    this.toastMsg.set(msg);
    setTimeout(() => this.toastMsg.set(''), 3000);
  }
}
