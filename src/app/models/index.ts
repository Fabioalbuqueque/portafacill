export type TipoUsuario = 'porteiro' | 'sindico';
export type Cargo = 'Porteiro' | 'Gerente' | 'Zelador';
export type Turno = 'diurno' | 'noite';
export type StatusEncomenda = 'pendente' | 'retirado';
export type TipoHistorico = 'chegada' | 'retirada';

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
