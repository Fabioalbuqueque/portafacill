import { Injectable, signal, computed, effect } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { Auth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from '@angular/fire/auth';
import { Sessao, Encomenda, HistoricoItem, Almoco, Cargo, Turno, ItemEntrega } from '../models';

type FirebaseItemEntrega = Omit<ItemEntrega, 'ts'> & { ts: string };
type FirebaseEncomenda = Omit<Encomenda, 'itens' | 'ts'> & { itens: FirebaseItemEntrega[]; ts: string };
type FirebaseHistoricoItem = Omit<HistoricoItem, 'ts'> & { ts: string };
type FirebaseAlmoco = Omit<Almoco, 'tsSaida' | 'tsRetorno'> & { tsSaida: string; tsRetorno?: string };

type FirebaseState = {
  encomendas: FirebaseEncomenda[];
  historico: FirebaseHistoricoItem[];
  moradores: Record<string, string>;
  setup: {
    nomeCondominio: string;
    senhaSindico: string;
    nomeSindico: string;
    whatsSindico: string;
    porteiros: string[];
    condominios: string[];
    porteirosPorCondominio: Record<string, string[]>;
    sindicos: Array<{ nome: string; senha: string; whats: string; condominio: string }>;
    cadastroInicialFeito: boolean;
  };
  almoco: FirebaseAlmoco | null;
  sessao: Sessao | null;
  tela: 'login' | 'lock' | 'app';
};

@Injectable({ providedIn: 'root' })
export class PortafacilService {
  private readonly SENHA_PADRAO_SINDICO = '1234';
  private readonly stateDocPath = doc(this.firestore, 'portafacil', 'state');

  sessao   = signal<Sessao | null>(null);
  tela     = signal<'login' | 'lock' | 'app'>('login');
  toastMsg = signal<string>('');

  private _encomendas = signal<Map<string, Encomenda>>(new Map());
  private _historico  = signal<HistoricoItem[]>([]);
  private _moradores  = signal<Map<string, string>>(new Map());
  private _almoco     = signal<Almoco | null>(null);
  private _porteiros  = signal<string[]>([]);
  private _porteirosPorCondominio = signal<Record<string, string[]>>({});
  private _condominios = signal<string[]>([]);
  private _sindicos = signal<Array<{ nome: string; senha: string; whats: string; condominio: string }>>([]);
  private _nomeCondominio = signal<string>('');
  private _senhaSindico = signal<string>(this.SENHA_PADRAO_SINDICO);
  private _nomeSindico = signal<string>('Síndico');
  private _whatsSindico = signal<string>('');
  private _cadastroInicialFeito = signal<boolean>(false);

  encomendas = computed(() => {
    const condominio = this.condominioAtivo();
    return new Map(
      Array.from(this._encomendas().entries()).filter(([, e]) => e.condominio === condominio)
    );
  });
  historico  = computed(() => {
    const condominio = this.condominioAtivo();
    return this._historico().filter(h => h.condominio === condominio);
  });
  almoco     = computed(() => this._almoco());

  stats = computed(() => ({
    totalApts:  this.encomendas().size,
    totalItens: Array.from(this.encomendas().values()).reduce((s, e) => s + e.quantidade, 0),
    retirados:  this.historico().filter(h => h.tipo === 'retirada').length,
  }));

  constructor(private firestore: Firestore, private auth: Auth) {
    this.loadFirebaseState();
    this.syncFirestore();
  }

  private buildFirebaseState(): FirebaseState {
    return {
      encomendas: Array.from(this._encomendas().values()).map(enc => ({
        ...enc,
        itens: enc.itens.map(item => ({ ...item, ts: item.ts.toISOString() })),
        ts: enc.ts.toISOString(),
      })),
      historico: this._historico().map(item => ({ ...item, ts: item.ts.toISOString() })),
      moradores: Object.fromEntries(this._moradores()),
      setup: {
        nomeCondominio: this._nomeCondominio(),
        senhaSindico: this._senhaSindico(),
        nomeSindico: this._nomeSindico(),
        whatsSindico: this._whatsSindico(),
        porteiros: this._porteiros(),
        condominios: this._condominios(),
        porteirosPorCondominio: this._porteirosPorCondominio(),
        sindicos: this._sindicos(),
        cadastroInicialFeito: this._cadastroInicialFeito(),
      },
      almoco: this._almoco() ? {
        ...this._almoco()!,
        tsSaida: this._almoco()!.tsSaida.toISOString(),
        tsRetorno: this._almoco()!.tsRetorno?.toISOString(),
      } : null,
      sessao: this.sessao(),
      tela: this.tela(),
    };
  }

  private applyFirebaseState(data: FirebaseState): void {
    this._encomendas.set(new Map(data.encomendas.map(enc => [enc.id, {
      ...enc,
      itens: enc.itens.map(item => ({ ...item, ts: new Date(item.ts) })),
      ts: new Date(enc.ts),
    }])));
    this._historico.set(data.historico.map(item => ({ ...item, ts: new Date(item.ts) })));
    this._moradores.set(new Map(Object.entries(data.moradores ?? {})));
    this._nomeCondominio.set(data.setup.nomeCondominio || '');
    this._senhaSindico.set(data.setup.senhaSindico || this.SENHA_PADRAO_SINDICO);
    this._nomeSindico.set(data.setup.nomeSindico || 'Síndico');
    this._whatsSindico.set(data.setup.whatsSindico || '');
    this._porteiros.set(data.setup.porteiros || []);
    this._condominios.set(data.setup.condominios || []);
    this._porteirosPorCondominio.set(data.setup.porteirosPorCondominio || {});
    this._sindicos.set(data.setup.sindicos || []);
    this._cadastroInicialFeito.set(data.setup.cadastroInicialFeito === true);
    this._almoco.set(data.almoco ? {
      ...data.almoco,
      tsSaida: new Date(data.almoco.tsSaida),
      tsRetorno: data.almoco.tsRetorno ? new Date(data.almoco.tsRetorno) : undefined,
    } : null);
    this.sessao.set(data.sessao || null);
    this.tela.set(data.tela || 'login');
  }

  private loadLegacyLocalStorage(): void {
    const enc = localStorage.getItem('pf-encomendas');
    const hist = localStorage.getItem('pf-historico');
    const sessao = localStorage.getItem('pf-sessao');
    const setup = localStorage.getItem('pf-setup');
    const nomeLegado = localStorage.getItem('pf-nome');

    if (enc) {
      this._encomendas.set(new Map(JSON.parse(enc)));
    }
    if (hist) {
      this._historico.set(JSON.parse(hist));
    }
    if (setup) {
      const cfg = JSON.parse(setup);
      this._nomeCondominio.set((cfg?.nomeCondominio || '').trim());
      this._senhaSindico.set((cfg?.senhaSindico || this.SENHA_PADRAO_SINDICO).trim());
      this._nomeSindico.set((cfg?.nomeSindico || 'Síndico').trim());
      this._whatsSindico.set((cfg?.whatsSindico || '').trim());
      this._porteiros.set(Array.isArray(cfg?.porteiros) ? cfg.porteiros : []);
      this._condominios.set(Array.isArray(cfg?.condominios) ? cfg.condominios : []);
      this._porteirosPorCondominio.set(cfg?.porteirosPorCondominio || {});
      this._sindicos.set(Array.isArray(cfg?.sindicos) ? cfg.sindicos : []);
      this._cadastroInicialFeito.set(cfg?.cadastroInicialFeito === true);
      if (this._sindicos().length > 0) {
        this._cadastroInicialFeito.set(true);
      }
    } else if (nomeLegado) {
      this._nomeCondominio.set(nomeLegado);
      this._condominios.set([nomeLegado]);
      this._porteirosPorCondominio.set({ [nomeLegado]: [] });
      this._cadastroInicialFeito.set(false);
    }
    if (sessao) {
      this.sessao.set(JSON.parse(sessao));
      this.tela.set('login');
    }
  }

  private async loadFirebaseState(): Promise<void> {
    try {
      const snap = await getDoc(this.stateDocPath);
      if (snap.exists()) {
        console.log('Firebase: estado carregado com sucesso.');
        this.applyFirebaseState(snap.data() as FirebaseState);
        return;
      }
      this.loadLegacyLocalStorage();
      await setDoc(this.stateDocPath, this.buildFirebaseState());
      console.log('Firebase: estado inicial gravado.');
    } catch (error) {
      console.error('Falha ao carregar estado do Firebase', error);
      this.loadLegacyLocalStorage();
    }
  }

  private syncFirestore() {
    effect(() => {
      setDoc(this.stateDocPath, this.buildFirebaseState())
        .then(() => console.log('Firebase: estado salvo com sucesso.'))
        .catch(error => {
          console.error('Falha ao salvar estado no Firebase', error);
        });
    });
  }

  private async signInSindico(email: string, senha: string): Promise<boolean> {
    try {
      await signInWithEmailAndPassword(this.auth, email, senha);
      console.log('Firebase Auth: login de síndico bem-sucedido.');
      return true;
    } catch (error) {
      console.warn('Firebase Auth: falha no login de síndico', error);
      return false;
    }
  }

  private async criarUsuarioFirebase(email: string, senha: string): Promise<void> {
    try {
      await createUserWithEmailAndPassword(this.auth, email, senha);
      console.log('Firebase Auth: usuário criado com sucesso.');
    } catch (error) {
      console.warn('Firebase Auth: não foi possível criar usuário', error);
    }
  }

  private emailValido(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  private generateReleaseCode(input: string): string {
    const hash = Array.from(input).reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) % 1000000, 0);
    return hash.toString().padStart(6, '0');
  }

  private findSindicoDoCondominio(condominioNome: string) {
    const cond = condominioNome.trim().toLowerCase();
    return this._sindicos().find(s => s.condominio.trim().toLowerCase() === cond);
  }

  codigoLiberacao(condominioNome?: string): string {
    const condominio = (condominioNome || this.condominioAtivo()).trim();
    if (!condominio) return '';
    const sindico = this.findSindicoDoCondominio(condominio);
    const senha = sindico ? sindico.senha : this._senhaSindico().trim();
    const chave = `${condominio.toLowerCase()}:${senha}`;
    return this.generateReleaseCode(chave);
  }

  verificarCodigoLiberacao(condominioNome: string, codigo: string): boolean {
    const esperado = this.codigoLiberacao(condominioNome);
    return codigo.trim() === esperado;
  }

  // ── WHATSAPP ─────────────────────────────────────────────────
  abrirWhatsApp(numero: string, mensagem: string) {
    if (!numero) return;

    const numLimpo = numero.replace(/\D/g, '');
    const url = `https://wa.me/55${numLimpo}?text=${encodeURIComponent(mensagem)}`;
    window.open(url, '_blank');
  }

  // ── Auth ─────────────────────────────────────────────────────
  private condominioAtivo(): string {
    const sessao = this.sessao();
    if (sessao?.predioNome) return sessao.predioNome;
    return this._nomeCondominio().trim();
  }

  logarPorteiro(nome: string, cargo: Cargo, turno: Turno, condominioNome?: string): void {
    if (!this.cadastroInicialConcluido()) {
      this.toast('Síndico precisa concluir o cadastro inicial.');
      return;
    }
    if (!condominioNome || !this.listarCondominios().includes(condominioNome)) {
      this.toast('Selecione um condomínio válido.');
      return;
    }
    const porteiros = this.getPorteiros(condominioNome);
    const porteiroExiste = porteiros.some(p => p.toLowerCase() === nome.toLowerCase());
    if (!porteiroExiste) {
      this.toast('Porteiro não cadastrado pelo síndico.');
      return;
    }
    const predioNome = condominioNome || this._nomeCondominio();
    this._nomeCondominio.set(predioNome);
    this.sessao.set({ tipo: 'porteiro', nome, cargo, turno, predioId: 'predio-1', predioNome });
    this.tela.set('app');
  }

  async logarSindico(email: string, senha: string): Promise<boolean> {
    if (!this.temCadastroInicial()) return false;
    const emailLimpo = email.trim().toLowerCase();
    const authOk = await this.signInSindico(emailLimpo, senha);
    if (!authOk) return false;

    const sindico = this._sindicos().find(s => s.nome.trim().toLowerCase() === emailLimpo && s.senha === senha);
    if (!sindico) {
      console.warn('Síndico não encontrado no estado local para o email', emailLimpo);
      return false;
    }

    this._nomeSindico.set(sindico.nome);
    this._senhaSindico.set(sindico.senha);
    this._whatsSindico.set(sindico.whats);
    this._nomeCondominio.set(sindico.condominio);
    const predioNome = sindico.condominio;
    this.sessao.set({ tipo: 'sindico', nome: sindico.nome, cargo: 'Síndico', predioId: 'predio-1', predioNome });
    this.tela.set('app');
    return true;
  }

  sair(): void {
    this.sessao.set(null);
    this.tela.set('login');
    this._almoco.set(null);
  }

  // ── Condomínio ───────────────────────────────────────────────
  temCadastroInicial(): boolean {
    return this._cadastroInicialFeito();
  }

  cadastroInicialConcluido(): boolean {
    return this.listarCondominios().length > 0 && this.temPorteiroCadastrado();
  }

  cadastrarInicial(emailSindico: string, senhaSindico: string, nomeCondominio: string, whatsSindico: string): boolean {
    const emailSindicoLimpo = emailSindico.trim();
    const senhaLimpa = senhaSindico.trim();
    const nomeCondominioLimpo = nomeCondominio.trim();
    const whatsLimpo = whatsSindico.replace(/\D/g, '');
    if (!this.emailValido(emailSindicoLimpo)) return false;
    if (senhaLimpa.length < 4) return false;
    if (nomeCondominioLimpo.length < 3) return false;
    if (whatsLimpo.length < 10) return false;

    this.criarUsuarioFirebase(emailSindicoLimpo, senhaLimpa);

    const sindicos = [...this._sindicos()];
    const idx = sindicos.findIndex(
      s =>
        s.nome.trim().toLowerCase() === emailSindicoLimpo.toLowerCase() &&
        s.condominio.trim().toLowerCase() === nomeCondominioLimpo.toLowerCase()
    );
    const novo = { nome: emailSindicoLimpo, senha: senhaLimpa, whats: whatsLimpo, condominio: nomeCondominioLimpo };
    if (idx >= 0) sindicos[idx] = novo;
    else sindicos.push(novo);
    this._sindicos.set(sindicos);

    const condominios = this.listarCondominios();
    if (!condominios.some(c => c.toLowerCase() === nomeCondominioLimpo.toLowerCase())) {
      this._condominios.set([...condominios, nomeCondominioLimpo]);
    }
    const map = { ...this._porteirosPorCondominio() };
    if (!map[nomeCondominioLimpo]) map[nomeCondominioLimpo] = [];
    this._porteirosPorCondominio.set(map);
    this._porteiros.set(Array.from(new Set(Object.values(map).flat())));

    this._nomeSindico.set(emailSindicoLimpo);
    this._senhaSindico.set(senhaLimpa);
    this._nomeCondominio.set(nomeCondominioLimpo);
    this._whatsSindico.set(whatsLimpo);
    this._cadastroInicialFeito.set(true);
    this.toast('Cadastro inicial concluído!');
    return true;
  }

  reiniciarCadastroInicial(): void {
    this.sessao.set(null);
    this.tela.set('login');
    this.toast('Preencha os dados para cadastrar um novo síndico.');
  }

  getWhatsSindico(): string {
    return this._whatsSindico();
  }

  getWhatsSindicoMascara(): string {
    const n = this._whatsSindico();
    if (!n) return 'não cadastrado';
    if (n.length <= 4) return n;
    return `${n.slice(0, 2)}*****${n.slice(-4)}`;
  }

  listarCondominios(): string[] {
    const lista = this._condominios()
      .map(c => c.trim())
      .filter(c => c.length >= 3 && c.toLowerCase() !== 'selecione');
    return Array.from(new Set(lista));
  }

  getPorteiros(condominioNome?: string): string[] {
    const cond = (condominioNome || this._nomeCondominio()).trim();
    if (!cond) return [];
    const map = this._porteirosPorCondominio();
    const lista = map[cond] || [];
    return Array.from(new Set(lista.map(p => p.trim()).filter(p => p.length >= 2)));
  }

  cadastrarPorteiro(nome: string, condominioNome?: string): boolean {
    const n = nome.trim();
    const cond = (condominioNome || this._nomeCondominio()).trim();
    if (n.length < 2) return false;
    if (!cond) return false;
    const lista = this.getPorteiros(cond);
    const existe = lista.some(p => p.toLowerCase() === n.toLowerCase());
    if (existe) return false;
    const map = { ...this._porteirosPorCondominio() };
    map[cond] = [...lista, n];
    this._porteirosPorCondominio.set(map);
    this._porteiros.set(Array.from(new Set(Object.values(map).flat())));
    return true;
  }

  removerPorteiro(nome: string, condominioNome?: string): void {
    const cond = (condominioNome || this._nomeCondominio()).trim();
    if (!cond) return;
    const map = { ...this._porteirosPorCondominio() };
    map[cond] = (map[cond] || []).filter(p => p !== nome);
    this._porteirosPorCondominio.set(map);
    this._porteiros.set(Array.from(new Set(Object.values(map).flat())));
  }

  getNomeCondominio(): string {
    const atual = this._nomeCondominio().trim();
    if (atual) return atual;
    const lista = this.listarCondominios();
    return lista[0] || 'Condomínio não cadastrado';
  }

  atualizarNomeCondominio(nome: string): void {
    const novoNome = nome.trim();
    if (!novoNome) return;
    const atual = this._nomeCondominio().trim();
    if (atual && atual.toLowerCase() === novoNome.toLowerCase()) {
      this._nomeCondominio.set(novoNome);
      const sessaoAtual = this.sessao();
      if (sessaoAtual) this.sessao.set({ ...sessaoAtual, predioNome: novoNome });
      return;
    }

    const lista = this.listarCondominios();
    const idx = lista.findIndex(c => c === atual);
    if (idx >= 0) {
      lista[idx] = novoNome;
      this._condominios.set(Array.from(new Set(lista)));
      const map = { ...this._porteirosPorCondominio() };
      map[novoNome] = map[atual] || [];
      if (atual !== novoNome) delete map[atual];
      this._porteirosPorCondominio.set(map);
    } else {
      this._condominios.set(Array.from(new Set([...lista, novoNome])));
      const map = { ...this._porteirosPorCondominio() };
      if (!map[novoNome]) map[novoNome] = [];
      this._porteirosPorCondominio.set(map);
    }

    if (atual) {
      this._encomendas.set(
        new Map(
          Array.from(this._encomendas().values()).map(enc => {
            if (enc.condominio !== atual) return [enc.id, enc] as const;
            const novoId = this.chave(enc.bloco, enc.apto, novoNome);
            return [novoId, { ...enc, id: novoId, condominio: novoNome }] as const;
          })
        )
      );

      this._historico.set(
        this._historico().map(item =>
          item.condominio === atual ? { ...item, condominio: novoNome } : item
        )
      );

      this._sindicos.set(
        this._sindicos().map(sindico =>
          sindico.condominio === atual ? { ...sindico, condominio: novoNome } : sindico
        )
      );
    }

    this._nomeCondominio.set(novoNome);
    const s = this.sessao();
    if (s) this.sessao.set({ ...s, predioNome: novoNome });
    this.toast(`Nome atualizado para "${novoNome}"!`);
  }

  selecionarCondominioAtivo(nome: string): void {
    const n = nome.trim();
    if (!n) return;
    if (!this.listarCondominios().includes(n)) return;
    this._nomeCondominio.set(n);
    const s = this.sessao();
    if (s) this.sessao.set({ ...s, predioNome: n });
  }

  adicionarCondominio(nome: string): boolean {
    const n = nome.trim();
    if (n.length < 3) return false;
    const lista = this.listarCondominios();
    const existe = lista.some(c => c.toLowerCase() === n.toLowerCase());
    if (existe) return false;
    this._condominios.set([...lista, n]);
    const map = { ...this._porteirosPorCondominio() };
    map[n] = [];
    this._porteirosPorCondominio.set(map);
    if (!this._nomeCondominio().trim()) this._nomeCondominio.set(n);
    return true;
  }

  temPorteiroCadastrado(): boolean {
    return Object.values(this._porteirosPorCondominio()).some(lista => lista.length > 0);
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
  chave(bloco: string, apto: string, condominioNome?: string): string {
    const condominio = (condominioNome || this.condominioAtivo()).trim();
    return `${condominio}::${bloco}-${apto.trim()}`;
  }

  getWppSalvo(bloco: string, apto: string, condominioNome?: string): string {
    return this._moradores().get(this.chave(bloco, apto, condominioNome)) || '';
  }

  registrarEncomenda(bloco: string, apto: string, wpp: string, desc: string, qtd: number): void {
    const s = this.sessao();
    if (!s) return;
    const condominio = s.predioNome;

    const k    = this.chave(bloco, apto, condominio);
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
        condominio,
        wpp: wpp || this.getWppSalvo(bloco, apto, condominio),
        quantidade: qtd,
        itens: [{ desc, qtd, ts: new Date() }],
        responsavelNome, responsavelCargo, eSubstituto,
        ts: new Date(), status: 'pendente',
      };

      map.set(k, novaEnc);
      msg = this.buildMsgChegada(novaEnc);
    }

    hist.unshift({ condominio, bloco, apto, wpp, msg, ts: new Date(), tipo: 'chegada' });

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

    hist.unshift({ condominio: enc.condominio, bloco: enc.bloco, apto: enc.apto, wpp: enc.wpp, msg, ts: new Date(), tipo: 'retirada' });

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
    const condominio = this.condominioAtivo();
    return Array.from(this._encomendas().values()).filter(e => e.bloco === bloco && e.condominio === condominio);
  }

  toast(msg: string): void {
    this.toastMsg.set(msg);
    setTimeout(() => this.toastMsg.set(''), 3000);
  }
}
