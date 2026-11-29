export type TipoUsuario = 'porteiro' | 'sindico';
export type Cargo = 'Porteiro' | 'Gerente' | 'Zelador';
/** Turno unificado com plantao.util (`noturno`). Aceitar `'noite'` só em migração legada. */
export type Turno = 'diurno' | 'noturno';
export type StatusEncomenda = 'pendente' | 'retirado';
export type TipoHistorico = 'chegada' | 'retirada';

/** Perfil público do síndico no Firestore — nunca incluir senha. */
export interface SindicoPerfil {
  nome: string;
  whats: string;
  condominio: string;
  codigoLiberacao: string;
  uid?: string;
  createdAt?: string;
}

export interface Sessao {
  tipo: TipoUsuario;
  nome: string;
  cargo: Cargo | 'Síndico';
  turno?: Turno;
  substituto?: string;
  tsEntrada: Date;
  predioId: string;
  predioNome: string;
}

export interface ItemEntrega {
  desc: string;
  qtd: number;
  ts: Date;
}

export interface Encomenda {
  id: string;
  condominio: string;
  bloco: string;
  apto: string;
  wpp: string;
  quantidade: number;
  itens: ItemEntrega[];
  responsavelNome: string;
  responsavelCargo: string | null;
  eSubstituto: boolean;
  ts: Date;
  status: StatusEncomenda;
}

export interface HistoricoItem {
  id?: string;
  condominio: string;
  bloco: string;
  apto: string;
  wpp: string;
  msg: string;
  ts: Date;
  tipo: TipoHistorico;
}

export interface Almoco {
  id: string;
  titularNome: string;
  substituto: string;
  tsSaida: Date;
  tsRetorno?: Date;
}

export interface HistoricoArquivado extends HistoricoItem {
  shiftReportId: string;
}

export interface ShiftReport {
  id: string;
  condominio: string;
  porteirNome: string;
  cargoPorteiro: Cargo;
  turnoPorteiro: Turno;
  tsEntrada: Date;
  tsSaida: Date;
  pdfUrl: string;
  totalChegadas: number;
  totalRetiradas: number;
  criadoEm: Date;
}
