import { Injectable, Inject, signal, computed, effect, OnDestroy, NgZone } from '@angular/core';
import { Firestore, doc, setDoc, onSnapshot, Unsubscribe, getDoc, collection, deleteDoc, query, orderBy, limit, deleteField, getDocs, where } from '@angular/fire/firestore';
import { Auth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, User } from '@angular/fire/auth';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { environment } from '../../environments/environment';
import {
  Encomenda,
  HistoricoItem,
  Almoco,
  Sessao,
  ItemEntrega,
  Cargo,
  Turno,
  ShiftReport,
  SindicoPerfil,
} from '../models';
import { montarResumoDia, ResumoDiaPlantoes, classificarPlantao, normalizarTurno, mascararWpp, resumoPeriodo, formatarTelefoneParaExibicao } from '../utils/plantao.util';
import { RelatorioPdfService } from './relatorio-pdf.service';

type FirebaseHistoricoItem = Omit<HistoricoItem, 'ts'> & { ts: string };
type FirebaseShiftReport = Omit<ShiftReport, 'tsEntrada' | 'tsSaida' | 'criadoEm'> & { tsEntrada: string; tsSaida: string; criadoEm: string };

type AppState = {
  encomendas: Map<string, Encomenda>;
  historico: HistoricoItem[];
  moradores: Map<string, string>;
  porteiros: string[];
  porteirosPorCondominio: Record<string, string[]>;
  condominios: string[];
  /** Códigos de liberação por nome de condomínio (sem senha). */
  codigosLiberacao: Record<string, string>;
  sindicos: SindicoPerfil[];
  nomeCondominio: string;
  nomeSindico: string;
  whatsSindico: string;
  cadastroInicialFeito: boolean;
  almoco: Almoco | null;
  relatorios: ShiftReport[];
};

@Injectable({ providedIn: 'root' })
export class PortafacilService implements OnDestroy {
  private readonly MIN_SENHA = 4;
  private readonly MIN_NOME_CONDOMINIO = 3;
  private readonly MIN_WHATSAPP = 10;
  private readonly MIN_NOME_PORTEIRO = 2;
  private readonly SESSION_STORAGE_KEY = 'portafacil_session';
  /** Sessão restaurada do localStorage sem passar por signIn — signOut não se aplica. */
  private sessaoRestauradaLocalmente = false;

  // ── Signals Públicos ──────────────────────────────────
  sessao = signal<Sessao | null>(null);
  tela = signal<'login' | 'lock' | 'app'>('login');
  toastMsg = signal<string>('');
  firebaseReady = signal(false);

  // ── State centralizado ────────────────────────────────
  private state = signal<AppState>({
    encomendas: new Map(),
    historico: [],
    moradores: new Map(),
    porteiros: [],
    porteirosPorCondominio: {},
    condominios: [],
    codigosLiberacao: {},
    sindicos: [],
    nomeCondominio: '',
    nomeSindico: 'Síndico',
    whatsSindico: '',
    cadastroInicialFeito: false,
    almoco: null,
    relatorios: [],
  });

  // ── Computed Signals (filtrados por condomínio ativo) ──
  encomendas = computed(() => {
    const condominio = this.condominioAtivo();
    const st = this.state();
    return new Map(
      Array.from(st.encomendas.entries()).filter(([, e]) => e.condominio === condominio)
    );
  });

  historico = computed(() => {
    const condominio = this.condominioAtivo();
    return this.state().historico.filter(h => h.condominio === condominio);
  });

  historicoUltimasDias = computed(() => {
    const condominio = this.condominioAtivo();
    const agora = new Date();
    const umDiaAtras = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
    return this.state().historico.filter(
      h => h.condominio === condominio && h.ts >= umDiaAtras
    );
  });

  cadastroInicialConcluido(): boolean {
    const st = this.state();
    return st.condominios.length > 0 && this.temPorteiroCadastrado();
  }

  almoco = computed(() => this.state().almoco);

   stats = computed(() => ({
    totalApts: this.encomendas().size,
    totalItens: Array.from(this.encomendas().values()).reduce((s, e) => s + e.quantidade, 0),
    retirados: this.historico().filter(h => h.tipo === 'retirada').length,
  }));

  relatorios = computed(() => {
    const condominio = this.condominioAtivo();
    const st = this.state();
    return st.relatorios
      .filter(r => r.condominio === condominio)
      .sort((a, b) => b.tsSaida.getTime() - a.tsSaida.getTime());
  });

  /** Resumo do dia separado por plantão diurno (07h–19h) e noturno (19h–07h). */
  resumoDiaPlantoes(dataRef: Date, condominio?: string): ResumoDiaPlantoes {
    const cond = condominio || this.condominioAtivo();
    const enc = Array.from(this.state().encomendas.values()).filter(e => e.condominio === cond);
    return montarResumoDia(
      this.state().historico,
      cond,
      dataRef,
      enc.length,
      enc.reduce((s, e) => s + e.quantidade, 0)
    );
  }

  /**
   * Busca on-demand de histórico para o resumo de um dia selecionado.
   *
   * O listener contínuo só carrega os 500 eventos mais recentes; para dias
   * anteriores, essa função consulta a faixa de datas diretamente no
   * Firestore. Use para gerar PDFs de dias antigos no painel do síndico.
   */
  async resumoDiaPlantoesCompleto(dataRef: Date, condominio?: string): Promise<ResumoDiaPlantoes> {
    const cond = condominio || this.condominioAtivo();
    const { from, to } = resumoPeriodo(dataRef);
    const extra = await this.buscarHistoricoFaixa(cond, from, to);

    // Mescla o que já está em memória com o que foi buscado, deduplicando por id.
    const memorizado = this.state().historico.filter(h => h.condominio === cond);
    const porId = new Map<string, HistoricoItem>();
    for (const h of memorizado) porId.set(h.id ?? `${h.condominio}-${h.ts.getTime()}-${h.msg}`, h);
    for (const h of extra) {
      const chave = h.id ?? `${h.condominio}-${h.ts.getTime()}-${h.msg}`;
      if (!porId.has(chave)) porId.set(chave, h);
    }
    const historico = Array.from(porId.values());

    const enc = Array.from(this.state().encomendas.values()).filter(e => e.condominio === cond);
    return montarResumoDia(
      historico,
      cond,
      dataRef,
      enc.length,
      enc.reduce((s, e) => s + e.quantidade, 0)
    );
  }

  /** Consulta eventos do histórico dentro de uma faixa de datas (para dias anteriores). */
  private async buscarHistoricoFaixa(condominio: string, from: Date, to: Date): Promise<HistoricoItem[]> {
    try {
      const slug = condominio.toLowerCase().replace(/\s+/g, '_');
      const q = query(
        collection(this.firestore, `condominios/${slug}/historico`),
        where('ts', '>=', from.toISOString()),
        where('ts', '<=', to.toISOString()),
        orderBy('ts', 'asc')
      );
      const snap = await this.ngZone.run(() => getDocs(q));
      return snap.docs
        .map(d => this.parseHistoricoFirebase(d.id, d.data()))
        .filter((h): h is HistoricoItem => !!h)
        .filter(h => h.ts >= from && h.ts <= to)
        .filter(h => h.condominio === condominio);
    } catch (error) {
      console.error('❌ Erro ao buscar histórico por faixa:', error);
      return [];
    }
  }

  // Computed para condomínio ativo (para efeitos reativos)
  private condominioAtivoComputed = computed(() => this.condominioAtivo());

  // ── Firebase Listener ─────────────────────────────────
  private firebaseUnsubscribe: Unsubscribe | null = null;
  private historicoUnsubscribe: Unsubscribe | null = null;
  private relatoriosUnsubscribe: Unsubscribe | null = null;
  private condominioUnsubscribe: Unsubscribe | null = null;
  private porteiroUnsubscribe: Unsubscribe | null = null;
  private sindicoUnsubscribe: Unsubscribe | null = null;
  private authUnsubscribe: (() => void) | null = null;
  private readonly HISTORICO_FIREBASE_LIMIT = 500;

  constructor(
    private firestore: Firestore,
    @Inject(Auth) private auth: Auth,
    private storage: Storage,
    private ngZone: NgZone,
    private relatorioPdf: RelatorioPdfService
  ) {
    this.initializeFirebaseSync();
    this.bindAuthSession();

    effect(() => {
      const condominio = this.condominioAtivoComputed();
      if (condominio && condominio.trim()) {
        this.listenFirebaseState();
        this.listenHistoricoFirebase();
        this.listenRelatoriosFirebase();
      }
    });
  }

  private porteiroDocId(nome: string, condominio: string): string {
    return `${condominio.toLowerCase().replace(/\s+/g, '_')}__${nome.toLowerCase().replace(/\s+/g, '_')}`;
  }

  private condominioDocId(nome: string): string {
    return nome.toLowerCase().replace(/\s+/g, '_');
  }

  private gerarCodigoLiberacaoAleatorio(): string {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }

  private savePorteiroFirebase(nome: string, condominio: string): void {
    const id = this.porteiroDocId(nome, condominio);
    this.ngZone.run(() => setDoc(doc(this.firestore, `porteiros/${id}`), {
      nome,
      condominio,
      condominioId: this.condominioDocId(condominio),
      updatedAt: new Date().toISOString(),
    }).catch(err => console.error('❌ Erro ao salvar porteiro:', err)));
  }

  private saveSessionToStorage(): void {
    const sessao = this.sessao();
    if (!sessao) {
      localStorage.removeItem(this.SESSION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(this.SESSION_STORAGE_KEY, JSON.stringify({
      ...sessao,
      tsEntrada: sessao.tsEntrada instanceof Date
        ? sessao.tsEntrada.toISOString()
        : sessao.tsEntrada,
    }));
  }

  private parseSessaoStorage(raw: string): Sessao | null {
    try {
      const data = JSON.parse(raw) as Sessao & { tsEntrada: string | Date; turno?: string };
      if (!data?.tipo || !data.predioNome) return null;
      return {
        ...data,
        turno: data.turno ? normalizarTurno(data.turno) : undefined,
        tsEntrada: new Date(data.tsEntrada),
      };
    } catch {
      return null;
    }
  }

  private applyRestoredSession(sessao: Sessao): void {
    this.sessao.set(sessao);
    this.updateState({ nomeCondominio: sessao.predioNome });
    this.tela.set('app');
    // Sessão restaurada localmente (porteiro não faz signIn no Firebase Auth),
    // então sair() não deve chamar signOut.
    this.sessaoRestauradaLocalmente = sessao.tipo === 'porteiro';
  }

  private clearLocalSession(): void {
    this.sessao.set(null);
    localStorage.removeItem(this.SESSION_STORAGE_KEY);
    this.tela.set('login');
  }

  /** Restaura sessão alinhada ao estado do Firebase Auth (síndico). */
  private bindAuthSession(): void {
    this.authUnsubscribe = onAuthStateChanged(this.auth, async (user) => {
      const raw = localStorage.getItem(this.SESSION_STORAGE_KEY);
      const stored = raw ? this.parseSessaoStorage(raw) : null;

      if (user) {
        this.listenSindicos();
        this.listenCondominios();
      } else {
        this.sindicoUnsubscribe?.();
        this.sindicoUnsubscribe = null;
        this.condominioUnsubscribe?.();
        this.condominioUnsubscribe = null;
      }

      // Sessão do síndico só se restaura com um usuário Auth ativo (email).
      if (stored?.tipo === 'sindico') {
        if (user) {
          this.applyRestoredSession(stored);
        } else {
          this.clearLocalSession();
        }
        return;
      }

      // Sessão do porteiro é restaurada do localStorage sem exigir Firebase Auth,
      // pois o porteiro não usa autenticação Firebase (apenas código de liberação).
      // A sessão persiste até o porteiro clicar em "Trocar Turno" ou "Sair".
      if (stored?.tipo === 'porteiro') {
        if (!this.sessao()) {
          this.applyRestoredSession(stored);
        }
      }
    });
  }

  /** Confere se o usuário autenticado é porteiro do condomínio informado. */
  private async porteiroDoCondominio(user: User, predioNome: string): Promise<boolean> {
    try {
      const token = await user.getIdTokenResult();
      return token.claims['role'] === 'porteiro'
        && token.claims['condominioId'] === this.condominioDocId(predioNome);
    } catch (error) {
      console.error('❌ Erro ao ler claims do porteiro:', error);
      return false;
    }
  }

  private initializeFirebaseSync(): void {
    try {
      // Porteiros (nomes cadastrados) são públicos — a tela de login precisa
      // listá-los antes do Auth. O sigilo real é o código de liberação.
      this.listenPorteiros();
      // Condomínios (incluem o código de liberação) e perfis de síndico só
      // são lidos com um usuário autenticado — regras bloqueiam leitura anônima.
      this.firebaseReady.set(true);
    } catch (error) {
      console.error('❌ Erro ao inicializar Firebase:', error);
    }
  }

  private saveCondominioFirebase(nome: string, codigoLiberacao?: string): void {
    const id = this.condominioDocId(nome);
    const payload: Record<string, string> = {
      nome,
      updatedAt: new Date().toISOString(),
    };
    if (codigoLiberacao) {
      payload['codigoLiberacao'] = codigoLiberacao;
    }
    this.ngZone.run(() => setDoc(doc(this.firestore, `condominios/${id}`), payload, { merge: true })
      .catch(err => console.error('❌ Erro ao salvar condomínio:', err)));
  }

  private listenPorteiros(): void {
  this.porteiroUnsubscribe?.();
  this.porteiroUnsubscribe = this.ngZone.run(() => onSnapshot(
    collection(this.firestore, 'porteiros'),
    (snapshot) => {
      const map: Record<string, string[]> = {};
      const condominios = new Set<string>();
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        const nome = data['nome'];
        const condominio = data['condominio'];
        if (typeof nome === 'string' && typeof condominio === 'string') {
          const key = condominio.trim();
          if (!map[key]) map[key] = [];
          map[key].push(nome.trim());
          condominios.add(key);
        }
      });
      // A coleção de porteiros é pública (login), então ela é a fonte da
      // lista de condomínios antes do Auth — a de `condominios` (código) é só de síndico.
      this.updateState({
        porteirosPorCondominio: map,
        condominios: Array.from(condominios),
      });
    },
    (error) => {
      console.error('❌ Erro ao ouvir porteiros:', error);
    }
  ));
}

  private listenCondominios(): void {
    this.condominioUnsubscribe?.();
    this.condominioUnsubscribe = this.ngZone.run(() => onSnapshot(
      collection(this.firestore, 'condominios'),
      (snapshot) => {
        const condominios: string[] = [];
        const codigosLiberacao: Record<string, string> = { ...this.state().codigosLiberacao };

        snapshot.docs.forEach(d => {
          const data = d.data();
          const nome = data?.['nome'];
          if (typeof nome === 'string' && nome.trim().length > 0) {
            condominios.push(nome.trim());
            const codigo = data?.['codigoLiberacao'];
            if (typeof codigo === 'string' && codigo.trim().length > 0) {
              codigosLiberacao[nome.trim()] = codigo.trim();
            }
          }
        });

        this.updateState({
          // Funde com os condomínios já conhecidos (vindos de `porteiros`),
          // caso um condomínio exista sem doc próprio em `condominios`.
          condominios: Array.from(new Set([...this.state().condominios, ...condominios])),
          codigosLiberacao,
        });
      },
      (error) => {
        console.error('❌ Erro ao ouvir condomínios:', error);
      }
    ));
  }

  private parseSindicoPerfil(data: Record<string, unknown>): SindicoPerfil | null {
    if (typeof data['nome'] !== 'string' || typeof data['condominio'] !== 'string') {
      return null;
    }
    return {
      nome: data['nome'],
      whats: typeof data['whats'] === 'string' ? data['whats'] : '',
      condominio: data['condominio'],
      codigoLiberacao: typeof data['codigoLiberacao'] === 'string' ? data['codigoLiberacao'] : '',
      uid: typeof data['uid'] === 'string' ? data['uid'] : undefined,
      createdAt: typeof data['createdAt'] === 'string' ? data['createdAt'] : undefined,
    };
  }

  private listenSindicos(): void {
    this.sindicoUnsubscribe?.();
    this.sindicoUnsubscribe = onSnapshot(
      collection(this.firestore, 'sindicos'),
      (snapshot) => {
        const sindicos = snapshot.docs
          .map(d => this.parseSindicoPerfil(d.data() as Record<string, unknown>))
          .filter((s): s is SindicoPerfil => !!s);

        const codigosLiberacao = { ...this.state().codigosLiberacao };
        for (const s of sindicos) {
          if (s.codigoLiberacao) {
            codigosLiberacao[s.condominio] = s.codigoLiberacao;
          }
        }
        this.updateState({ sindicos, codigosLiberacao });
      },
      (error) => {
        console.error('❌ Erro ao ouvir síndicos:', error);
      }
    );
  }

  ngOnDestroy(): void {
    this.firebaseUnsubscribe?.();
    this.historicoUnsubscribe?.();
    this.relatoriosUnsubscribe?.();
    this.condominioUnsubscribe?.();
    this.porteiroUnsubscribe?.();
    this.sindicoUnsubscribe?.();
    this.authUnsubscribe?.();
  }

 
  /**
   * Obtém o caminho do condomínio ativo no Firestore
   */
  private getCondominioPath(): string {
    const condominio = this.condominioAtivo().toLowerCase().replace(/\s+/g, '_');
    return `condominios/${condominio}`;
  }

     /**
   * Escuta mudanças em tempo real das encomendas
   */
  private listenFirebaseState(): void {
    const condominio = this.condominioAtivo();
    if (!condominio.trim()) {
      console.log('⏸️ Listener Firebase pausado - nenhum condomínio ativo');
      return;
    }

    try {
      const path = this.getCondominioPath();
      const encomendasRef = collection(this.firestore, `${path}/encomendas`);

      // Unsubscribe do listener anterior se existir
      this.firebaseUnsubscribe?.();

      // Nova inscrição
      this.firebaseUnsubscribe = this.ngZone.run(() => onSnapshot(
        encomendasRef,
        (snapshot) => {
          try {
            const map = new Map<string, Encomenda>();

            snapshot.forEach(doc => {
              const data = doc.data();
              if (!this.isValidEncomenda(data)) return;

              // Preferir o id presente nos dados (quando salvamos usando a chave como id)
              const key = (data as any)['id'] || doc.id;

              map.set(key, {
                ...data,
                ts: new Date(data['ts']),
                itens: (data['itens'] || []).map((i: any) => ({
                  ...i,
                  ts: new Date(i['ts'])
                }))
              } as Encomenda);
            });

            this.updateState({ encomendas: map });
          } catch (error) {
            console.error('❌ Erro ao processar snapshot:', error);
          }
        },
        (error) => {
          console.error('❌ Erro no listener Firebase:', error);
        }
      ));
    } catch (error) {
      console.error('❌ Erro ao configurar listener:', error);
    }
  }

  /** Escuta histórico de mensagens do condomínio ativo no Firestore. */
  private listenHistoricoFirebase(): void {
    const condominio = this.condominioAtivo();
    if (!condominio.trim()) return;

    try {
      const path = this.getCondominioPath();
      const historicoRef = collection(this.firestore, `${path}/historico`);
      const q = query(historicoRef, orderBy('ts', 'desc'), limit(this.HISTORICO_FIREBASE_LIMIT));

      this.historicoUnsubscribe?.();

      this.historicoUnsubscribe = this.ngZone.run(() => onSnapshot(
        q,
        (snapshot) => {
          try {
            const doCondominio = snapshot.docs
              .map(d => this.parseHistoricoFirebase(d.id, d.data()))
              .filter((h): h is HistoricoItem => !!h);

            const st = this.state();
            const outros = st.historico.filter(h => h.condominio !== condominio);
            const merged = [...outros, ...doCondominio].sort(
              (a, b) => b.ts.getTime() - a.ts.getTime()
            );

            this.updateState({ historico: merged });
          } catch (error) {
            console.error('❌ Erro ao processar histórico:', error);
          }
        },
        (error) => {
          console.error('❌ Erro no listener de histórico:', error);
        }
      ));
    } catch (error) {
      console.error('❌ Erro ao configurar listener de histórico:', error);
    }
  }

  private parseShiftReportFirebase(id: string, data: Record<string, unknown>): ShiftReport | null {
    if (
      typeof data['condominio'] !== 'string' ||
      typeof data['porteirNome'] !== 'string' ||
      !data['tsEntrada'] ||
      !data['tsSaida']
    ) {
      return null;
    }
    return {
      id: typeof data['id'] === 'string' ? data['id'] : id,
      condominio: data['condominio'],
      porteirNome: data['porteirNome'],
      cargoPorteiro: (data['cargoPorteiro'] as Cargo) || 'Porteiro',
      turnoPorteiro: normalizarTurno(String(data['turnoPorteiro'] || 'diurno')),
      tsEntrada: new Date(data['tsEntrada'] as string),
      tsSaida: new Date(data['tsSaida'] as string),
      pdfUrl: typeof data['pdfUrl'] === 'string' ? data['pdfUrl'] : '',
      totalChegadas: Number(data['totalChegadas'] || 0),
      totalRetiradas: Number(data['totalRetiradas'] || 0),
      criadoEm: new Date((data['criadoEm'] as string) || (data['tsSaida'] as string)),
    };
  }

  private listenRelatoriosFirebase(): void {
    const condominio = this.condominioAtivo();
    if (!condominio.trim()) return;

    try {
      const path = this.getCondominioPath();
      const relatoriosRef = collection(this.firestore, `${path}/relatorios`);
      const q = query(relatoriosRef, orderBy('tsSaida', 'desc'), limit(50));

      this.relatoriosUnsubscribe?.();
      this.relatoriosUnsubscribe = this.ngZone.run(() => onSnapshot(
        q,
        (snapshot) => {
          try {
            const doCondominio = snapshot.docs
              .map(d => this.parseShiftReportFirebase(d.id, d.data() as Record<string, unknown>))
              .filter((r): r is ShiftReport => !!r);

            const st = this.state();
            const outros = st.relatorios.filter(r => r.condominio !== condominio);
            this.updateState({ relatorios: [...outros, ...doCondominio] });
          } catch (error) {
            console.error('❌ Erro ao processar relatórios:', error);
          }
        },
        (error) => {
          console.error('❌ Erro no listener de relatórios:', error);
        }
      ));
    } catch (error) {
      console.error('❌ Erro ao configurar listener de relatórios:', error);
    }
  }

  private parseHistoricoFirebase(id: string, data: Record<string, unknown>): HistoricoItem | null {
    if (
      typeof data['condominio'] !== 'string' ||
      typeof data['bloco'] !== 'string' ||
      typeof data['apto'] !== 'string' ||
      typeof data['msg'] !== 'string' ||
      typeof data['tipo'] !== 'string' ||
      !data['ts']
    ) {
      return null;
    }

    return {
      id,
      condominio: data['condominio'],
      bloco: data['bloco'],
      apto: data['apto'],
      wpp: typeof data['wpp'] === 'string' ? data['wpp'] : '',
      msg: data['msg'],
      ts: new Date(data['ts'] as string),
      tipo: data['tipo'] as HistoricoItem['tipo'],
    };
  }

  private novoHistoricoId(): string {
    return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  private saveHistoricoFirebase(item: HistoricoItem): void {
    if (!item.id) return;

    try {
      const path = this.getCondominioPath();
      const payload: FirebaseHistoricoItem = {
        condominio: item.condominio,
        bloco: item.bloco,
        apto: item.apto,
        wpp: item.wpp,
        msg: item.msg,
        ts: item.ts.toISOString(),
        tipo: item.tipo,
      };

      this.ngZone.run(() => setDoc(doc(this.firestore, `${path}/historico/${item.id}`), payload)
        .catch(err => console.error('❌ Erro ao salvar histórico:', err)));
    } catch (error) {
      console.error('❌ Erro ao preparar histórico:', error);
    }
  }

  /**
   * Valida estrutura de encomenda do Firebase
   */
  private isValidEncomenda(data: any): boolean {
    return data && 
           typeof data === 'object' && 
           data['id'] && 
           data['bloco'] && 
           data['apto'] && 
           data['ts'];
  }
  /**
   * Atualiza estado centralizado
   */
  private updateState(partial: Partial<AppState>): void {
    this.state.update(s => ({ ...s, ...partial }));
  }

  // ── AUTH ──────────────────────────────────────────────

  /**
   * Autentica porteiro no Firebase e obtém sessão
   * Versão sem Cloud Functions: valida o código localmente
   */
  async logarPorteiro(nome: string, cargo: Cargo, turno: Turno, condominioNome?: string): Promise<boolean> {
    if (!nome?.trim()) {
      this.toast('❌ Nome do porteiro é obrigatório');
      return false;
    }

    if (!this.cadastroInicialConcluido()) {
      this.toast('⚠️ Síndico precisa concluir o cadastro inicial');
      return false;
    }

    if (!condominioNome || !this.listarCondominios().includes(condominioNome)) {
      this.toast('❌ Selecione um condomínio válido');
      return false;
    }

    const porteiros = this.getPorteiros(condominioNome);
    const porteiroExiste = porteiros.some(p => p.toLowerCase() === nome.toLowerCase());

    if (!porteiroExiste) {
      this.toast('❌ Porteiro não cadastrado pelo síndico');
      return false;
    }

    // VALIDAÇÃO LOCAL: Confere o código de liberação
    const codigoValido = await this.verificarCodigoLiberacao(condominioNome, this.codigoLiberacaoPendente);
    if (!codigoValido) {
      this.toast('❌ Código de liberação inválido');
      return false;
    }

    const predioNome = condominioNome || this.state().nomeCondominio;
    const predioId = this.condominioDocId(predioNome);

    this.updateState({ nomeCondominio: predioNome });
    this.sessao.set({
      tipo: 'porteiro',
      nome,
      cargo,
      turno: normalizarTurno(turno),
      tsEntrada: new Date(),
      predioId,
      predioNome,
    });
    this.saveSessionToStorage();
    this.tela.set('app');
    this.toast('✅ Login realizado com sucesso!');
    return true;
  }

  /** Código digitado pelo porteiro, guardado só até a validação. */
  private codigoLiberacaoPendente = '';

  /** Recebe o código digitado na tela de login antes de autenticar o porteiro. */
  definirCodigoLiberacaoPendente(codigo: string): void {
    this.codigoLiberacaoPendente = codigo.trim();
  }

  /**
   * Autentica síndico no Firebase
   */
  async logarSindico(email: string, senha: string): Promise<boolean> {
    const emailLimpo = email.trim().toLowerCase();

    try {
      const authOk = await this.signInSindico(emailLimpo, senha);
      if (!authOk) return false;

      const sindico = await this.buscarSindicoFirestore(emailLimpo);

      if (!sindico) {
        this.toast('❌ Síndico não encontrado');
        return false;
      }

      const predioId = this.condominioDocId(sindico.condominio);
      this.updateState({
        nomeSindico: sindico.nome,
        whatsSindico: sindico.whats,
        nomeCondominio: sindico.condominio,
      });

      this.sessao.set({
        tipo: 'sindico',
        nome: sindico.nome,
        cargo: 'Síndico',
        tsEntrada: new Date(),
        predioId,
        predioNome: sindico.condominio,
      });
      this.saveSessionToStorage();

      this.tela.set('app');
      return true;
    } catch (error) {
      console.error(error);
      this.toast('❌ Erro no login');
      return false;
    }
  }

  /**
   * Faz logout
   */
  async sair(): Promise<void> {
    this.sessao.set(null);
    this.saveSessionToStorage();
    this.tela.set('login');
    this.updateState({ almoco: null });

    // Sessão restaurada do localStorage (porteiro não faz signIn no Auth):
    // não há usuário no Auth, então o signOut não se aplica.
    if (this.sessaoRestauradaLocalmente) {
      this.sessaoRestauradaLocalmente = false;
      return;
    }

    try {
      await signOut(this.auth);
    } catch (error) {
      console.warn('⚠️ Falha ao encerrar Firebase Auth:', error);
    }
  }

  /**
   * Troca de turno: desloga o porteiro atual para que outro porteiro possa entrar.
   * O próximo porteiro entra normalmente pela tela de login.
   */
  async trocarTurno(): Promise<void> {
    const s = this.sessao();
    if (!s || s.tipo !== 'porteiro') {
      this.toast('❌ Apenas porteiros podem trocar de turno');
      return;
    }

    await this.sair();
    this.toast('✅ Turno encerrado. Próximo porteiro pode entrar.');
  }

  // ── VALIDAÇÕES ────────────────────────────────────────

  /**
   * Envia e-mail de recuperação de senha do síndico (P1.A6).
   * Usa `sendPasswordResetEmail` do Firebase Auth — o link chega no e-mail
   * cadastrado, não mais no WhatsApp.
   */
  async recuperarSenhaSindico(email: string): Promise<boolean> {
    const emailLimpo = email.trim().toLowerCase();
    if (!this.emailValido(emailLimpo)) {
      this.toast('❌ Informe um e-mail válido');
      return false;
    }

    try {
      await this.ngZone.run(() => sendPasswordResetEmail(this.auth, emailLimpo));
      this.toast('✅ E-mail de recuperação enviado');
      return true;
    } catch (error: any) {
      if (error?.code === 'auth/user-not-found') {
        this.toast('❌ E-mail não cadastrado');
      } else if (error?.code === 'auth/too-many-requests') {
        this.toast('❌ Muitas tentativas. Tente mais tarde.');
      } else {
        console.error('❌ Erro ao enviar e-mail de recuperação:', error);
        this.toast('❌ Não foi possível enviar o e-mail');
      }
      return false;
    }
  }

  private signInSindico(email: string, senha: string): Promise<boolean> {
    return this.ngZone.run(() => signInWithEmailAndPassword(this.auth, email, senha)
      .then(() => true)
      .catch((error) => {
        console.warn('❌ Firebase Auth: falha no login', error.code);
        return false;
      }));
  }

  private async criarUsuarioFirebase(email: string, senha: string): Promise<boolean> {
    try {
      await this.ngZone.run(() => createUserWithEmailAndPassword(this.auth, email, senha));
      return true;
    } catch (error: any) {
      console.warn('⚠️ Erro ao criar usuário:', error.code);
      if (error.code === 'auth/email-already-in-use') {
        this.toast('❌ Este email já está cadastrado');
      } else {
        this.toast('❌ Erro ao criar conta');
      }
      return false;
    }
  }

  private emailValido(email: string): boolean {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email.trim());
  }

  // ── CONDOMÍNIOS ───────────────────────────────────────

  /**
   * Retorna condomínio ativo (da sessão ou configuração)
   */
  private condominioAtivo(): string {
    const sessao = this.sessao();
    if (sessao?.predioNome) return sessao.predioNome;
    return this.state().nomeCondominio.trim();
  }

  /**
   * Verifica se tem cadastro inicial
   */
  temCadastroInicial(): boolean {
    return this.state().cadastroInicialFeito;

    
  }
  

  /**
   * Verifica se cadastro está completo (tem condominios e porteiros)
   * 
   */

private async salvarSindicoFirestore(dados: SindicoPerfil): Promise<void> {
  const id = dados.nome.toLowerCase().replace(/\s+/g, '_');
  // Nunca persistir senha — apenas perfil + código de liberação
  const payload: SindicoPerfil = {
    nome: dados.nome,
    whats: dados.whats,
    condominio: dados.condominio,
    codigoLiberacao: dados.codigoLiberacao,
    uid: dados.uid || this.auth.currentUser?.uid,
    createdAt: dados.createdAt || new Date().toISOString(),
  };

  await this.ngZone.run(() => setDoc(doc(this.firestore, `sindicos/${id}`), {
    ...payload,
    // Remove senha legada se ainda existir no documento
    senha: deleteField(),
  }, { merge: true }));
}

private async buscarSindicoFirestore(email: string): Promise<SindicoPerfil | null> {
  const id = email.toLowerCase().replace(/\s+/g, '_');
  const refDoc = doc(this.firestore, `sindicos/${id}`);
  const snap = await this.ngZone.run(async () => getDoc(refDoc));
  if (!snap.exists()) return null;
  return this.parseSindicoPerfil(snap.data() as Record<string, unknown>);
}

  
  /**
   * Cadastra sindico e condominio inicial
   */
  /**
 * Cadastra sindico e condominio inicial
 */
async cadastrarInicial(
  emailSindico: string,
  senhaSindico: string,
  nomeCondominio: string,
  whatsSindico: string
): Promise<boolean> {
  // Validações
  const emailLimpo = emailSindico.trim();
  const senhaLimpa = senhaSindico.trim();
  const nomeCondLimpo = nomeCondominio.trim();
  const whatsLimpo = whatsSindico.replace(/\D/g, '');

  if (!this.emailValido(emailLimpo)) {
    this.toast('❌ Email inválido');
    return false;
  }
  if (senhaLimpa.length < this.MIN_SENHA) {
    this.toast(`❌ Senha deve ter no mínimo ${this.MIN_SENHA} caracteres`);
    return false;
  }
  if (nomeCondLimpo.length < this.MIN_NOME_CONDOMINIO) {
    this.toast(`❌ Nome deve ter no mínimo ${this.MIN_NOME_CONDOMINIO} caracteres`);
    return false;
  }
  if (whatsLimpo.length < this.MIN_WHATSAPP) {
    this.toast(`❌ WhatsApp inválido (${this.MIN_WHATSAPP} dígitos)`);
    return false;
  }

  try {
    const usuarioCriado = await this.criarUsuarioFirebase(emailLimpo, senhaLimpa);
    if (!usuarioCriado) {
      return false;
    }

    const codigoLiberacao = this.gerarCodigoLiberacaoAleatorio();
    const st = this.state();
    const sindicos = [...st.sindicos];
    const idx = sindicos.findIndex(
      s =>
        s.nome.toLowerCase() === emailLimpo.toLowerCase() &&
        s.condominio.toLowerCase() === nomeCondLimpo.toLowerCase()
    );

    const novo: SindicoPerfil = {
      nome: emailLimpo,
      whats: whatsLimpo,
      condominio: nomeCondLimpo,
      codigoLiberacao,
      uid: this.auth.currentUser?.uid,
      createdAt: new Date().toISOString(),
    };

    if (idx >= 0) sindicos[idx] = novo;
    else sindicos.push(novo);

    const condominios = this.listarCondominios();
    if (!condominios.some(c => c.toLowerCase() === nomeCondLimpo.toLowerCase())) {
      condominios.push(nomeCondLimpo);
    }

    const porteirosPorCondominio = { ...st.porteirosPorCondominio };
    if (!porteirosPorCondominio[nomeCondLimpo]) {
      porteirosPorCondominio[nomeCondLimpo] = [];
    }

    const codigosLiberacao = { ...st.codigosLiberacao, [nomeCondLimpo]: codigoLiberacao };

    this.updateState({
      sindicos,
      condominios,
      porteirosPorCondominio,
      codigosLiberacao,
      nomeSindico: emailLimpo,
      nomeCondominio: nomeCondLimpo,
      whatsSindico: whatsLimpo,
      cadastroInicialFeito: true,
    });

    await this.salvarSindicoFirestore(novo);
    this.saveCondominioFirebase(nomeCondLimpo, codigoLiberacao);

    this.toast('✅ Cadastro inicial concluído!');
    return true;
  } catch (error) {
    console.error('❌ Erro ao cadastrar:', error);
    this.toast('❌ Erro inesperado ao cadastrar');
    return false;
  }
}

  /**
   * Reinicia cadastro
   */
  reiniciarCadastroInicial(): void {
    this.sessao.set(null);
    this.tela.set('login');
    this.toast('Preencha os dados para cadastrar um novo síndico');
  }

  /**
   * Lista condominios válidos
   */
  listarCondominios(): string[] {
    const lista = this.state().condominios
      .map(c => c.trim())
      .filter(c => c.length >= this.MIN_NOME_CONDOMINIO && c.toLowerCase() !== 'selecione');
    return Array.from(new Set(lista));
  }

  /**
   * Adiciona novo condominio
   */
  adicionarCondominio(nome: string): boolean {
    const n = nome.trim();
    if (n.length < this.MIN_NOME_CONDOMINIO) {
      this.toast(`❌ Mínimo ${this.MIN_NOME_CONDOMINIO} caracteres`);
      return false;
    }

    const lista = this.listarCondominios();
    const existe = lista.some(c => c.toLowerCase() === n.toLowerCase());
    if (existe) {
      this.toast('❌ Condominio já existe');
      return false;
    }

    const st = this.state();
    const porteirosPorCondominio = { ...st.porteirosPorCondominio };
    porteirosPorCondominio[n] = [];
    const codigoLiberacao = this.gerarCodigoLiberacaoAleatorio();

    this.updateState({
      condominios: [...lista, n],
      porteirosPorCondominio,
      codigosLiberacao: { ...st.codigosLiberacao, [n]: codigoLiberacao },
      nomeCondominio: n,
    });

    this.saveCondominioFirebase(n, codigoLiberacao);

    this.toast(`✅ Condomínio "${n}" adicionado!`);
    return true;
  }

  /**
   * Atualiza nome do condominio
   */
  atualizarNomeCondominio(nome: string): void {
    const novoNome = nome.trim();
    if (!novoNome) {
      this.toast('❌ Nome não pode estar vazio');
      return;
    }

    const st = this.state();
    const atual = st.nomeCondominio.trim();

    if (atual.toLowerCase() === novoNome.toLowerCase()) {
      this.updateState({ nomeCondominio: novoNome });
      const sessaoAtual = this.sessao();
      if (sessaoAtual) {
        this.sessao.set({ ...sessaoAtual, predioNome: novoNome });
      }
      return;
    }

    try {
      const lista = this.listarCondominios();
      const idx = lista.findIndex(c => c === atual);

      const porteirosPorCondominio = { ...st.porteirosPorCondominio };
      if (idx >= 0) {
        lista[idx] = novoNome;
        porteirosPorCondominio[novoNome] = porteirosPorCondominio[atual] || [];
        delete porteirosPorCondominio[atual];
      } else {
        lista.push(novoNome);
        porteirosPorCondominio[novoNome] = [];
      }

      // Atualiza encomendas
      const encomendas = new Map(st.encomendas);
      Array.from(encomendas.entries()).forEach(([chave, enc]) => {
        if (enc.condominio === atual) {
          const novoId = this.chave(enc.bloco, enc.apto, novoNome);
          encomendas.delete(chave);
          encomendas.set(novoId, { ...enc, id: novoId, condominio: novoNome });
        }
      });

      // Atualiza historico
      const historico = st.historico.map(item =>
        item.condominio === atual ? { ...item, condominio: novoNome } : item
      );

      // Atualiza sindicos
      const sindicos = st.sindicos.map(sindico =>
        sindico.condominio === atual ? { ...sindico, condominio: novoNome } : sindico
      );

      this.updateState({
        condominios: Array.from(new Set(lista)),
        porteirosPorCondominio,
        encomendas,
        historico,
        sindicos,
        nomeCondominio: novoNome,
      });

      const sessaoAtual = this.sessao();
      if (sessaoAtual) {
        this.sessao.set({ ...sessaoAtual, predioNome: novoNome });
      }

      this.toast(`✅ Nome atualizado para "${novoNome}"!`);
    } catch (error) {
      console.error('❌ Erro ao atualizar condomínio:', error);
      this.toast('❌ Erro ao atualizar');
    }
  }

  /**
   * Seleciona condominio ativo
   */
  selecionarCondominioAtivo(nome: string): void {
    const n = nome.trim();
    if (!n || !this.listarCondominios().includes(n)) {
      this.toast('❌ Condomínio inválido');
      return;
    }

    this.updateState({ nomeCondominio: n });
    const s = this.sessao();
    if (s) this.sessao.set({ ...s, predioNome: n });
  }

  /**
   * Retorna nome do condominio atual
   */
  getNomeCondominio(): string {
    const atual = this.state().nomeCondominio.trim();
    if (atual) return atual;
    const lista = this.listarCondominios();
    return lista[0] || '❌ Condomínio não cadastrado';
  }

  // ── PORTEIROS ─────────────────────────────────────────

  /**
   * Lista porteiros de um condominio
   */
  getPorteiros(condominioNome?: string): string[] {
    const cond = (condominioNome || this.state().nomeCondominio).trim();
    if (!cond) return [];

    const map = this.state().porteirosPorCondominio;
    const lista = map[cond] || [];
    return Array.from(new Set(
      lista.map(p => p.trim()).filter(p => p.length >= this.MIN_NOME_PORTEIRO)
    ));
  }

  /**
   * Cadastra novo porteiro
   */
  cadastrarPorteiro(nome: string, condominioNome?: string): boolean {
    const n = nome.trim();
    const cond = (condominioNome || this.state().nomeCondominio).trim();

    if (n.length < this.MIN_NOME_PORTEIRO) {
      this.toast(`❌ Mínimo ${this.MIN_NOME_PORTEIRO} caracteres`);
      return false;
    }
    if (!cond) {
      this.toast('❌ Condomínio inválido');
      return false;
    }

    const lista = this.getPorteiros(cond);
    if (lista.some(p => p.toLowerCase() === n.toLowerCase())) {
      this.toast('❌ Porteiro já cadastrado');
      return false;
    }

    try {
      const st = this.state();
      const map = { ...st.porteirosPorCondominio };
      map[cond] = [...lista, n];

      const porteiros = Array.from(
        new Set(Object.values(map).flat())
      );

      this.updateState({
        porteirosPorCondominio: map,
        porteiros,
      });

      // Salva porteiro no Firebase
      this.savePorteiroFirebase(n, cond);

      this.toast(`✅ Porteiro "${n}" cadastrado!`);
      return true;
    } catch (error) {
      console.error('❌ Erro ao cadastrar porteiro:', error);
      this.toast('❌ Erro ao cadastrar');
      return false;
    }
  }

  /**
   * Remove porteiro
   */
  removerPorteiro(nome: string, condominioNome?: string): void {
    const cond = (condominioNome || this.state().nomeCondominio).trim();
    if (!cond) return;

    try {
      const st = this.state();
      const map = { ...st.porteirosPorCondominio };
      map[cond] = (map[cond] || []).filter(p => p !== nome);

      const porteiros = Array.from(new Set(Object.values(map).flat()));

      this.updateState({
        porteirosPorCondominio: map,
        porteiros,
      });

      const id = this.porteiroDocId(nome, cond);
      this.ngZone.run(() => deleteDoc(doc(this.firestore, `porteiros/${id}`))
        .catch(err => console.error('❌ Erro ao remover porteiro no Firebase:', err)));

      this.toast(`✅ Porteiro removido`);
    } catch (error) {
      console.error('❌ Erro ao remover porteiro:', error);
    }
  }

  /**
   * Verifica se tem porteiro cadastrado
   */
  temPorteiroCadastrado(): boolean {
    const st = this.state();
    return Object.values(st.porteirosPorCondominio).some(lista => lista.length > 0);
  }

  // ── WHATSAPP ──────────────────────────────────────────

  /**
   * P1.A9 — Retorna o número de WhatsApp mascarado para exibição (LGPD).
   */
  mascararWpp(numero: string | null | undefined): string {
    return mascararWpp(numero);
  }

  /**
   * Formata um número de telefone bruto de forma amigável para exibição.
   * @param numero Número bruto (ex.: '+5581999990000').
   * @returns Ex.: '(81) 99999-0000'.
   */
  formatarTelefone(numero: string | null | undefined): string {
    return formatarTelefoneParaExibicao(numero);
  }

  /**
   * Abre WhatsApp com mensagem pré-preenchida
   */
  abrirWhatsApp(numero: string, mensagem: string): void {
    if (!numero?.trim() || !mensagem?.trim()) return;

    try {
      const numLimpo = numero.replace(/\D/g, '');
      const url = `https://wa.me/55${numLimpo}?text=${encodeURIComponent(mensagem)}`;
      window.open(url, '_blank');
    } catch (error) {
      console.error('❌ Erro ao abrir WhatsApp:', error);
    }
  }

  /**
   * Retorna What's do sindico
   */
  getWhatsSindico(): string {
    return this.state().whatsSindico;
  }

  /**
   * Retorna What's mascarado
   */
  getWhatsSindicoMascara(): string {
    const n = this.state().whatsSindico;
    if (!n) return '❌ não cadastrado';
    if (n.length <= 4) return n;
    return `${n.slice(0, 2)}*****${n.slice(-4)}`;
  }

  // ── LIBRAÇÃO ───────────────────────────────────────────

  /**
   * Retorna código de liberação persistido (não derivado de senha).
   * Se ausente e houver síndico autenticado, gera e grava um novo.
   */
  async codigoLiberacao(condominioNome?: string): Promise<string> {
    const condominio = (condominioNome || this.condominioAtivo()).trim();
    if (!condominio) return '';

    const st = this.state();
    const doMapa = st.codigosLiberacao[condominio]
      || Object.entries(st.codigosLiberacao).find(([k]) => k.toLowerCase() === condominio.toLowerCase())?.[1];
    if (doMapa) return doMapa;

    const sindico = st.sindicos.find(
      s => s.condominio?.toLowerCase().trim() === condominio.toLowerCase().trim()
    );
    if (sindico?.codigoLiberacao) return sindico.codigoLiberacao;

    // Fallback: lê doc do condomínio no Firestore
    try {
      const id = this.condominioDocId(condominio);
      const snap = await this.ngZone.run(async () => getDoc(doc(this.firestore, `condominios/${id}`)));
      const codigo = snap.exists() ? snap.data()?.['codigoLiberacao'] : null;
      if (typeof codigo === 'string' && codigo.trim()) {
        this.updateState({
          codigosLiberacao: { ...this.state().codigosLiberacao, [condominio]: codigo.trim() },
        });
        return codigo.trim();
      }
    } catch (error) {
      console.error('❌ Erro ao buscar código de liberação:', error);
    }

    // Migração: condomínios antigos sem código — só síndico autenticado pode criar
    if (this.sessao()?.tipo === 'sindico' && this.auth.currentUser) {
      const novoCodigo = this.gerarCodigoLiberacaoAleatorio();
      this.saveCondominioFirebase(condominio, novoCodigo);

      const perfil = st.sindicos.find(
        s => s.condominio?.toLowerCase().trim() === condominio.toLowerCase().trim()
      ) || st.sindicos.find(s => s.nome === this.sessao()?.nome);

      if (perfil) {
        const atualizado: SindicoPerfil = { ...perfil, codigoLiberacao: novoCodigo };
        await this.salvarSindicoFirestore(atualizado);
        this.updateState({
          sindicos: st.sindicos.map(s =>
            s.nome === atualizado.nome && s.condominio === atualizado.condominio ? atualizado : s
          ),
          codigosLiberacao: { ...st.codigosLiberacao, [condominio]: novoCodigo },
        });
      } else {
        this.updateState({
          codigosLiberacao: { ...st.codigosLiberacao, [condominio]: novoCodigo },
        });
      }
      return novoCodigo;
    }

    return '';
  }

  /**
   * Verifica código de liberação
   * Valida localmente sem precisar de Firestore (para porteiro não autenticado)
   */
  async verificarCodigoLiberacao(condominioNome: string, codigo: string): Promise<boolean> {
    const st = this.state();
    const condominio = condominioNome.trim();

    // 1. Tenta buscar do mapa em memória
    const doMapa = st.codigosLiberacao[condominio]
      || Object.entries(st.codigosLiberacao).find(([k]) => k.toLowerCase() === condominio.toLowerCase())?.[1];

    if (doMapa) {
      if (codigo.trim() !== doMapa) {
        this.toast('❌ Código de liberação inválido.');
        return false;
      }
      return true;
    }

    // 2. Tenta buscar do perfil do síndico
    const sindico = st.sindicos.find(
      s => s.condominio?.toLowerCase().trim() === condominio.toLowerCase().trim()
    );

    if (sindico?.codigoLiberacao) {
      if (codigo.trim() !== sindico.codigoLiberacao) {
        this.toast('❌ Código de liberação inválido.');
        return false;
      }
      return true;
    }

    // 3. Se não encontrou em lugar nenhum
    this.toast('❌ Código não encontrado. O síndico precisa criar o código de liberação.');
    return false;
  }

  // ── ALMOÇO ────────────────────────────────────────────

  /**
   * Inicia período de almoço
   */
  iniciarAlmoco(): void {
    const s = this.sessao();
    if (!s) {
      this.toast('❌ Nenhuma sessão ativa');
      return;
    }

    this.updateState({
      almoco: {
        id: Date.now().toString(),
        titularNome: s.nome,
        substituto: '',
        tsSaida: new Date(),
      },
    });

    this.tela.set('lock');
  }

  /**
   * Finaliza turno do porteiro atual e gera PDF do relatório
   */
  private async finalizarTurno(): Promise<void> {
    const s = this.sessao();
    if (!s || s.tipo !== 'porteiro') return;

    try {
      const st = this.state();
      const condominio = s.predioNome;
      const turnoAtual = normalizarTurno(s.turno);
      const tsEntrada = s.tsEntrada instanceof Date ? s.tsEntrada : new Date(s.tsEntrada);

      // Determina dataRef baseado no tsEntrada usando a mesma lógica de classificarPlantao
      const { dataRef } = classificarPlantao(tsEntrada);

      // Filtra histórico do turno específico
      const todoHistorico = st.historico.filter(h => h.condominio === condominio);
      const historicoTurno = todoHistorico.filter(h => {
        const { turno: turnoEvento, dataRef: dataRefEvento } = classificarPlantao(h.ts);
        return turnoEvento === turnoAtual &&
               dataRefEvento.getTime() === dataRef.getTime();
      });

      // Cria o ShiftReport
      const shiftReport: ShiftReport = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        condominio,
        porteirNome: s.nome,
        cargoPorteiro: s.cargo as Cargo,
        turnoPorteiro: turnoAtual,
        tsEntrada,
        tsSaida: new Date(),
        pdfUrl: '',
        totalChegadas: historicoTurno.filter(h => h.tipo === 'chegada').length,
        totalRetiradas: historicoTurno.filter(h => h.tipo === 'retirada').length,
        criadoEm: new Date(),
      };

      const pdfBlob = await this.relatorioPdf.gerarRelatorioPdfTurno(
        shiftReport,
        historicoTurno
      );

      // Tenta salvar PDF em Firebase Storage — falha não bloqueia a troca
      let pdfUrl = '';
      try {
        pdfUrl = await this.uploadPdfShiftReport(shiftReport.id, pdfBlob, condominio);
        shiftReport.pdfUrl = pdfUrl;
      } catch (storageError) {
        console.warn('⚠️ Não foi possível salvar o PDF no Storage, seguindo sem ele:', storageError);
      }

      // Salva ShiftReport no Firestore
      await this.salvarShiftReportFirebase(shiftReport);

      // Atualiza estado
      const relatorios = [...st.relatorios, shiftReport];
      this.updateState({ relatorios });

      this.toast(pdfUrl ? '✅ Relatório de turno gerado com sucesso!' : '⚠️ Turno finalizado (PDF indisponível)');
    } catch (error) {
      console.error('❌ Erro ao finalizar turno:', error);
      this.toast('⚠️ Erro ao gerar relatório do turno');
    }
  }

  /**
   * Gera relatório de troca de plantão para o síndico
   */
  private async gerarRelatorioTrocaPlantao(porteiroNome: string, substitutoNome: string, isAlmoco: boolean): Promise<void> {
    try {
      const s = this.sessao();
      if (!s || s.tipo !== 'porteiro') return;

      const condominio = s.predioNome;
      const tsTroca = new Date();

      const report: ShiftReport = {
        id: `${isAlmoco ? 'almoco' : 'troca'}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        condominio,
        porteirNome: porteiroNome,
        cargoPorteiro: s.cargo as Cargo,
        turnoPorteiro: normalizarTurno(s.turno),
        tsEntrada: s.tsEntrada,
        tsSaida: tsTroca,
        pdfUrl: '',
        totalChegadas: 0,
        totalRetiradas: 0,
        criadoEm: tsTroca,
      };

      // Cria um PDF simples para a troca de plantão
      const pdfBlob = await this.relatorioPdf.gerarRelatorioPdfTrocaPlantao(
        report,
        substitutoNome,
        isAlmoco
      );

      // Tenta salvar PDF em Firebase Storage — falha não bloqueia a troca
      let pdfUrl = '';
      try {
        pdfUrl = await this.uploadPdfShiftReport(report.id, pdfBlob, condominio);
        report.pdfUrl = pdfUrl;
      } catch (storageError) {
        console.warn('⚠️ Não foi possível salvar o PDF no Storage, seguindo sem ele:', storageError);
      }

      // Salva ShiftReport no Firestore
      await this.salvarShiftReportFirebase(report);

      // Atualiza estado
      const st = this.state();
      const relatorios = [...st.relatorios, report];
      this.updateState({ relatorios });
    } catch (error) {
      console.error('❌ Erro ao gerar relatório de troca de plantão:', error);
      this.toast('⚠️ Erro ao gerar relatório de troca de plantão');
    }
  }


  /**
   * Faz upload do PDF do ShiftReport para Firebase Storage
   */
  private async uploadPdfShiftReport(
    reportId: string,
    pdfBlob: Blob,
    condominio: string
  ): Promise<string> {
    const storagePath = `relatorios/${this.condominioDocId(condominio)}/${reportId}.pdf`;
    const storageRef = ref(this.storage, storagePath);
    await this.ngZone.run(() => uploadBytes(storageRef, pdfBlob));
    return this.ngZone.run(() => getDownloadURL(storageRef));
  }

  /**
   * Salva ShiftReport no Firestore
   */
  private async salvarShiftReportFirebase(report: ShiftReport): Promise<void> {
    try {
      const path = this.getCondominioPath();
      const payload: FirebaseShiftReport = {
        id: report.id,
        condominio: report.condominio,
        porteirNome: report.porteirNome,
        cargoPorteiro: report.cargoPorteiro,
        turnoPorteiro: report.turnoPorteiro,
        tsEntrada: report.tsEntrada.toISOString(),
        tsSaida: report.tsSaida.toISOString(),
        pdfUrl: report.pdfUrl,
        totalChegadas: report.totalChegadas,
        totalRetiradas: report.totalRetiradas,
        criadoEm: report.criadoEm.toISOString(),
      };

      await this.ngZone.run(() =>
        setDoc(doc(this.firestore, `${path}/relatorios/${report.id}`), payload)
      );
    } catch (error) {
      console.error('❌ Erro ao salvar ShiftReport:', error);
      throw error;
    }
  }

  /**
   * Assume portaria durante almoço
   */
  async assumirPortaria(nomeSubstituto: string): Promise<void> {
    const nomeSubstituido = nomeSubstituto?.trim();
    if (!nomeSubstituido) {
      this.toast('❌ Nome do substituto é obrigatório');
      return;
    }

    const alm = this.state().almoco;
    if (!alm) {
      this.toast('❌ Nenhum período de almoço ativo');
      return;
    }

    try {
      // ✅ FINALIZA TURNO E GERA PDF
      await this.finalizarTurno();

      // ✅ GERA RELATÓRIO DA TROCA DE PLANTÃO PARA O SÍNDICO
      await this.gerarRelatorioTrocaPlantao(alm.titularNome, nomeSubstituido, true);

      this.updateState({
        almoco: { ...alm, substituto: nomeSubstituido },
      });

      const s = this.sessao();
      if (s) {
        this.sessao.set({ 
          ...s, 
          substituto: nomeSubstituido,
          tsEntrada: new Date()
        });
      }

      this.tela.set('app');
      this.toast(`✅ ${nomeSubstituido} assumiu a portaria!`);
    } catch (error) {
      console.error('❌ Erro ao assumir portaria:', error);
      this.toast('❌ Erro ao processar troca de plantão');
    }
  }

  /**
   * Cancela o período de almoço e retorna à portaria sem substituir o porteiro
   */
  cancelarAlmoco(): void {
    const s = this.sessao();
    if (!s || s.tipo !== 'porteiro') {
      this.toast('❌ Nenhuma sessão ativa');
      this.tela.set('login');
      return;
    }

    this.updateState({ almoco: null });
    this.tela.set('app');
    this.toast('✅ Almoço cancelado — bem-vindo de volta!');
  }


  // ── MENSAGENS ─────────────────────────────────────────

  private saudacao(): string {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'Bom dia';
    if (h >= 12 && h < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  private linhaResp(eSubstituto: boolean, nome: string, cargo: string | null): string {
    return eSubstituto
      ? `👤 *Responsável na portaria:* ${nome}`
      : `👤 *${cargo} de plantão:* ${nome}`;
  }

  buildMsgChegada(enc: Encomenda, entregador?: string): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';
    const ultimoItem = enc.itens[enc.itens.length - 1];

    const linhaEntregador = entregador?.trim()
      ? `🚚 *Entregador:* ${entregador.trim()}\n`
      : '';

    return (
      `📦 *${this.saudacao()}!!CHEGOU ENTREGA NA PORTARIA PARA VOCÊ!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `📋 *Item:* ${ultimoItem?.desc || 'Sem descrição'}\n` +
      `🏢 *Bloco:* ${enc.bloco}\n` +
      `📦 *Quantidade:* ${enc.quantidade}\n` +
      linhaEntregador +
      `🕐 *Data/Hora:* ${new Date(enc.ts).toLocaleString('pt-BR')}\n` +
      `${this.linhaResp(enc.eSubstituto, enc.responsavelNome, enc.responsavelCargo)}\n\n` +
      `✅ Sua entrega foi registrada, e está disponível para retirada!`
    );
  }

  buildMsgNovaEntrega(enc: Encomenda, novaQtd: number, novoDesc: string, entregador?: string): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';
    const total = enc.quantidade + novaQtd;

    const linhaEntregador = entregador?.trim()
      ? `🚚 *Entregador:* ${entregador.trim()}\n`
      : '';

    return (
      `📦 *${this.saudacao()}!!NOVA ENTREGA NA PORTARIA!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `📋 *Item:* ${novoDesc}\n` +
      `🏢 *Bloco:* ${enc.bloco}\n` +
      `📦 *Quantidade adicionada:* ${novaQtd}\n` +
      `📦 *Total de itens aguardando:* ${total}\n` +
      linhaEntregador +
      `🕐 *Data/Hora:* ${new Date().toLocaleString('pt-BR')}\n` +
      `${this.linhaResp(enc.eSubstituto, enc.responsavelNome, enc.responsavelCargo)}\n\n` +
      `✅Sua encomenda está disponível na Portaria. Favor realizar a retirada o mais breve possível.!`
    );
  }

  buildMsgRetirada(enc: Encomenda, quemRetrou: string): string {
    const predioNome = this.sessao()?.predioNome || 'Condomínio';

    return (
      `✅ *${this.saudacao()}!!ENTREGA CONCLUÍDA!*\n\n` +
      `🏠 *Condomínio:* ${predioNome}\n` +
      `🏢 *Bloco:* ${enc.bloco} · *Apto:* ${enc.apto}\n` +
      `📦 *Total de itens retirados:* ${enc.quantidade}\n` +
      `🕐 *Retirada em:* ${new Date().toLocaleString('pt-BR')}\n` +
      `🙋 *Retirado por:* ${quemRetrou}\n\n` +
      `📬 Entrega concluída com sucesso!\n_Obrigado pela sua atenção e até a próxima!_`
    );
  }

  // ── ENCOMENDAS ────────────────────────────────────────

  /**
   * Gera chave única para encomenda
   */
  chave(bloco: string, apto: string, condominioNome?: string): string {
    const bloco_trimmed = bloco?.trim() || '';
    const apto_trimmed = apto?.trim() || '';
    const condominio = (condominioNome || this.condominioAtivo()).trim();

    if (!bloco_trimmed || !apto_trimmed) {
      throw new Error('❌ Bloco e apto são obrigatórios');
    }

    return `${condominio}::${bloco_trimmed}-${apto_trimmed}`;
  }

  /**
   * Retorna WhatsApp salvo do morador
   */
  getWppSalvo(bloco: string, apto: string, condominioNome?: string): string {
    try {
      const k = this.chave(bloco, apto, condominioNome);
      return this.state().moradores.get(k) || '';
    } catch {
      return '';
    }
  }

  /**
   * Registra nova encomenda
   */
  registrarEncomenda(
    bloco: string,
    apto: string,
    wpp: string,
    desc: string,
    qtd: number,
    entregador?: string
  ): void {
    try {
      // Validações
      if (!bloco?.trim() || !apto?.trim()) {
        this.toast('❌ Bloco e apto são obrigatórios');
        return;
      }
      if (!desc?.trim()) {
        this.toast('❌ Descrição é obrigatória');
        return;
      }
      if (qtd <= 0) {
        this.toast('❌ Quantidade deve ser maior que 0');
        return;
      }

      const s = this.sessao();
      if (!s) {
        this.toast('❌ Nenhuma sessão ativa');
        return;
      }

      const condominio = s.predioNome;
      const k = this.chave(bloco, apto, condominio);
      const st = this.state();

      // Atualiza moradores
      const moradores = new Map(st.moradores);
      if (wpp?.trim()) {
        moradores.set(k, wpp);
      }

      // Prepara dados da encomenda
      const eSubstituto = !!s.substituto;
      const responsavelNome = eSubstituto ? s.substituto! : s.nome;
      const responsavelCargo = eSubstituto ? null : (s.cargo as string);

      const encomendas = new Map(st.encomendas);
      const historico = [...st.historico];

      let msg: string;

      if (encomendas.has(k)) {
        // Encomenda existente - adiciona item
        const enc = encomendas.get(k)!;
        msg = this.buildMsgNovaEntrega(enc, qtd, desc, entregador);

        const novoItem: ItemEntrega = { desc, qtd, ts: new Date() };
        encomendas.set(k, {
          ...enc,
          quantidade: enc.quantidade + qtd,
          itens: [...enc.itens, novoItem],
        });
      } else {
        // Nova encomenda
        const novaEnc: Encomenda = {
          id: k,
          bloco,
          apto,
          condominio,
          wpp: wpp ? wpp.trim() : this.getWppSalvo(bloco, apto, condominio),
          quantidade: qtd,
          itens: [{ desc, qtd, ts: new Date() }],
          responsavelNome,
          responsavelCargo,
          eSubstituto,
          ts: new Date(),
          status: 'pendente',
        };

        encomendas.set(k, novaEnc);
        msg = this.buildMsgChegada(novaEnc, entregador);
      }

      const itemHistorico: HistoricoItem = {
        id: this.novoHistoricoId(),
        condominio,
        bloco,
        apto,
        wpp: wpp?.trim() || '',
        msg,
        ts: new Date(),
        tipo: 'chegada',
      };
      historico.unshift(itemHistorico);

      // Salva no state
      this.updateState({
        encomendas,
        historico,
        moradores,
      });

      // Envia para Firebase
      this.saveEncomendaFirebase(encomendas.get(k)!);
      this.saveHistoricoFirebase(itemHistorico);

      // Envia WhatsApp
      const wppFinal = wpp?.trim() || this.getWppSalvo(bloco, apto, condominio);
      if (wppFinal) {
        this.abrirWhatsApp(wppFinal, msg);
      }

      this.toast('✅ Encomenda registrada com sucesso!');
    } catch (error) {
      console.error('❌ Erro ao registrar encomenda:', error);
      this.toast('❌ Erro ao registrar');
    }
  }

  /**
   * Salva encomenda no Firebase
   */
  private saveEncomendaFirebase(enc: Encomenda): void {
    try {
      const path = this.getCondominioPath();
      const tsOriginal = enc.ts instanceof Date ? enc.ts : new Date(enc.ts);
      this.ngZone.run(() => setDoc(doc(this.firestore, `${path}/encomendas/${enc.id}`), {
        ...enc,
        ts: tsOriginal.toISOString(),
        updatedAt: new Date().toISOString(),
        itens: enc.itens.map(i => ({
          ...i,
          ts: (i.ts instanceof Date ? i.ts : new Date(i.ts)).toISOString(),
        })),
      }).catch(err => console.error('❌ Erro ao salvar Firebase:', err)));
    } catch (error) {
      console.error('❌ Erro ao preparar Firebase:', error);
    }
  }

  /**
   * Confirma retirada de encomenda
   */
  confirmarRetirada(chave: string, quemRetrou: string): void {
    try {
      if (this.sessao()?.tipo === 'sindico') {
        this.toast('Apenas o porteiro pode confirmar retirada.');
        return;
      }

      if (!chave?.trim() || !quemRetrou?.trim()) {
        this.toast('❌ Dados incompletos');
        return;
      }

      const st = this.state();
      const enc = st.encomendas.get(chave);

      if (!enc) {
        this.toast('❌ Encomenda não encontrada');
        return;
      }

      const msg = this.buildMsgRetirada(enc, quemRetrou);
      const historico = [...st.historico];
      const encomendas = new Map(st.encomendas);

      const itemHistorico: HistoricoItem = {
        id: this.novoHistoricoId(),
        condominio: enc.condominio,
        bloco: enc.bloco,
        apto: enc.apto,
        wpp: enc.wpp,
        msg,
        ts: new Date(),
        tipo: 'retirada',
      };
      historico.unshift(itemHistorico);

      encomendas.delete(chave);

      this.updateState({
        encomendas,
        historico,
      });

      // Deleta do Firebase
      this.deleteEncomendaFirebase(chave);
      this.saveHistoricoFirebase(itemHistorico);

      // Envia WhatsApp
      if (enc.wpp?.trim()) {
        this.abrirWhatsApp(enc.wpp, msg);
      }

      this.toast('✅ Retirada confirmada!');
    } catch (error) {
      console.error('❌ Erro ao confirmar retirada:', error);
      this.toast('❌ Erro ao confirmar');
    }
  }

  /**
   * Deleta encomenda do Firebase
   */
  private deleteEncomendaFirebase(chaveEncomenda: string): void {
    try {
      const path = this.getCondominioPath();
      this.ngZone.run(() => deleteDoc(doc(this.firestore, `${path}/encomendas/${chaveEncomenda}`))
        .catch(err => console.error('⚠️ Erro ao deletar Firebase:', err)));
    } catch (error) {
      console.error('❌ Erro ao preparar exclusão:', error);
    }
  }

  /**
   * Lista encomendas de um bloco
   */
  getEncomendasBloco(bloco: string): Encomenda[] {
    if (!bloco?.trim()) return [];

    const condominio = this.condominioAtivo();
    return Array.from(this.state().encomendas.values()).filter(
      e => e.bloco === bloco && e.condominio === condominio
    );
  }

  /**
   * Busca os relatórios de turno de um dia, direto no Firestore.
   *
   * O listener contínuo só guarda os 50 mais recentes, então dias anteriores
   * somem da lista. A consulta cobre o dia inteiro mais a madrugada seguinte,
   * porque o plantão noturno termina às 07h do dia seguinte.
   */
  async buscarRelatoriosDoDia(dataRef: Date, condominioNome?: string): Promise<ShiftReport[]> {
    const condominio = (condominioNome || this.condominioAtivo()).trim();
    if (!condominio) return [];

    const inicio = new Date(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate());
    const fim = new Date(inicio);
    fim.setDate(fim.getDate() + 1);
    fim.setHours(7, 0, 0, 0);

    try {
      const slug = this.condominioDocId(condominio);
      const q = query(
        collection(this.firestore, `condominios/${slug}/relatorios`),
        where('tsSaida', '>=', inicio.toISOString()),
        where('tsSaida', '<', fim.toISOString()),
        orderBy('tsSaida', 'desc')
      );
      const snap = await this.ngZone.run(() => getDocs(q));
      return snap.docs
        .map(d => this.parseShiftReportFirebase(d.id, d.data() as Record<string, unknown>))
        .filter((r): r is ShiftReport => !!r)
        .filter(r => r.condominio === condominio);
    } catch (error) {
      console.error('❌ Erro ao buscar relatórios do dia:', error);
      return [];
    }
  }

  /**
   * Lista relatórios de turnos do condomínio ativo
   */
  getRelatorios(condominioNome?: string): ShiftReport[] {
    const condominio = (condominioNome || this.condominioAtivo()).trim();
    if (!condominio) return [];
    
    const st = this.state();
    return st.relatorios
      .filter(r => r.condominio === condominio)
      .sort((a, b) => b.tsSaida.getTime() - a.tsSaida.getTime());
  }

  /**
   * Baixa o PDF de um relatório de turno.
   *
   * Se o arquivo já foi salvo no Storage, abre o link. Se não foi (falha de
   * upload na hora da troca, ou relatório de dia anterior sem arquivo), busca
   * as movimentações do dia no Firestore e gera o PDF na hora.
   */
  async baixarPdfRelatorio(rel: ShiftReport): Promise<void> {
    if (rel.pdfUrl?.trim()) {
      this.abrirPdf(rel.pdfUrl);
      return;
    }

    this.toast('Gerando PDF do dia…');
    try {
      const { from, to } = resumoPeriodo(rel.tsEntrada);
      const eventos = await this.buscarHistoricoFaixa(rel.condominio, from, to);
      const turno = normalizarTurno(rel.turnoPorteiro);
      const historicoTurno = eventos.filter(h => {
        const { turno: turnoEvento, dataRef } = classificarPlantao(h.ts);
        return turnoEvento === turno && dataRef.getTime() === classificarPlantao(rel.tsEntrada).dataRef.getTime();
      });

      const blob = await this.relatorioPdf.gerarRelatorioPdfTurno(rel, historicoTurno);
      const url = URL.createObjectURL(blob);
      const nome = `turno-${rel.porteirNome}-${rel.tsSaida.toISOString().slice(0, 10)}.pdf`.replace(/\s+/g, '-');
      this.baixarArquivo(url, nome);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.toast('✅ PDF gerado');
    } catch (error) {
      console.error('❌ Erro ao gerar PDF do relatório:', error);
      this.toast('❌ Não foi possível gerar o PDF');
    }
  }

  private abrirPdf(pdfUrl: string): void {
    try {
      window.open(pdfUrl, '_blank');
      this.toast('✅ PDF aberto em nova aba');
    } catch (error) {
      console.error('❌ Erro ao abrir PDF:', error);
      this.toast('❌ Erro ao abrir PDF');
    }
  }

  private baixarArquivo(url: string, nome: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
  }

  // ── TOAST ─────────────────────────────────────────────

  /**
   * Mostra mensagem de toast
   */
  toast(msg: string): void {
    this.toastMsg.set(msg);
    setTimeout(() => this.toastMsg.set(''), 3000);
  }
}