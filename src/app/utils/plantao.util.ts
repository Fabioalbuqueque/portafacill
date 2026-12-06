import { HistoricoItem, Turno } from '../models';
import { startOfDay, periodoTurno } from './date.util';

export type PlantaoTurno = 'diurno' | 'noturno';

/** Normaliza valores legados (`noite`) para o enum canônico. */
export function normalizarTurno(turno: string | null | undefined): Turno {
  if (turno === 'noite' || turno === 'noturno') return 'noturno';
  return 'diurno';
}

/**
 * P1.A9 — Máscara de WhatsApp para exibição em interface (LGPD).
 * Mantém os 4 últimos dígitos e esconde o resto.
 * @param numero Número de telefone (dígitos apenas).
 * @returns Ex.: '***-4321' ou '***' para números curtos.
 */
export function mascararWpp(numero: string | null | undefined): string {
  if (!numero) return '';
  const digitos = numero.replace(/\D/g, '');
  if (digitos.length <= 4) return digitos;
  return '***' + digitos.substring(digitos.length - 4);
}

export interface ResumoPlantao {
  turno: PlantaoTurno;
  chegadas: number;
  retiradas: number;
  eventos: HistoricoItem[];
}

export interface ResumoDiaPlantoes {
  data: Date;
  condominio: string;
  diurno: ResumoPlantao;
  noturno: ResumoPlantao;
  pendentesAptos: number;
  pendentesItens: number;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function classificarPlantao(ts: Date): { turno: PlantaoTurno; dataRef: Date } {
  const h = ts.getHours();
  if (h >= 7 && h < 19) return { turno: 'diurno', dataRef: startOfDay(ts) };
  if (h >= 19) return { turno: 'noturno', dataRef: startOfDay(ts) };
  const ref = startOfDay(ts);
  ref.setDate(ref.getDate() - 1);
  return { turno: 'noturno', dataRef: ref };
}

export function filtrarHistoricoDoDia(historico: HistoricoItem[], condominio: string, dataRef: Date): HistoricoItem[] {
  const dia = startOfDay(dataRef);
  return historico
    .filter(h => h.condominio === condominio)
    .filter(h => isSameDay(classificarPlantao(h.ts).dataRef, dia))
    .sort((a, b) => b.ts.getTime() - a.ts.getTime());
}

export function montarResumoDia(
  historico: HistoricoItem[],
  condominio: string,
  dataRef: Date,
  pendentesAptos: number,
  pendentesItens: number
): ResumoDiaPlantoes {
  const eventos = filtrarHistoricoDoDia(historico, condominio, dataRef);
  const mk = (turno: PlantaoTurno, ev: HistoricoItem[]): ResumoPlantao => ({
    turno,
    chegadas: ev.filter(e => e.tipo === 'chegada').length,
    retiradas: ev.filter(e => e.tipo === 'retirada').length,
    eventos: ev,
  });
  return {
    data: startOfDay(dataRef),
    condominio,
    diurno: mk('diurno', eventos.filter(e => classificarPlantao(e.ts).turno === 'diurno')),
    noturno: mk('noturno', eventos.filter(e => classificarPlantao(e.ts).turno === 'noturno')),
    pendentesAptos,
    pendentesItens,
  };
}

export function formatarDataBr(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Período (início/fim) de um resumo de dia selecionado.
 * O noturno vai de 19h do dia até 06:59 do dia seguinte.
 * Diurno: 07:00–18:59 do mesmo dia.
 *
 * Usado pela busca on-demand no Firestore para garantir que eventos
 * de dias anteriores estejam inclusos, mesmo fora da janela dos
 * 500 mais recentes carregada pelo listener contínuo.
 */
export function resumoPeriodo(dataRef: Date): { from: Date; to: Date } {
  return periodoTurno(dataRef, 'noturno');
}

/**
 * Formata um número de telefone de forma amigável para exibição.
 * Mantém apenas os dígitos e formata como (DD) NNNNN-NNNN.
 * @param numero Número de telefone bruto.
 * @returns Ex.: '(81) 99999-0000' ou o número original se não for válido.
 */
export function formatarTelefoneParaExibicao(numero: string | null | undefined): string {
  if (!numero) return '';
  const digitos = numero.replace(/\D/g, '');
  if (digitos.length < 10) return numero;

  const ddd = digitos.slice(0, 2);
  const parte1 = digitos.slice(2, 7);
  const parte2 = digitos.slice(7, 11);

  if (parte2.length === 4) {
    return `(${ddd}) ${parte1}-${parte2}`;
  }
  return numero;
}
