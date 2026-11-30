/** Início do dia (meia-noite local). */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Fim do dia (23:59:59.999 local). */
export function endOfDay(d: Date): Date {
  const e = startOfDay(d);
  e.setHours(23, 59, 59, 999);
  return e;
}

/**
 * Período de um turno (diurno/noturno) na data informada.
 * Diurno: 07:00–18:59 do mesmo dia.
 * Noturno: 19:00 do mesmo dia até 06:59 do dia seguinte.
 * Usado para carregar histórico de PDFs de dias anteriores fora da janela dos 500 mais recentes.
 */
export function periodoTurno(dataRef: Date, turno: 'diurno' | 'noturno'): { from: Date; to: Date } {
  const inicio = startOfDay(dataRef);
  if (turno === 'diurno') {
    const from = new Date(inicio); from.setHours(7, 0, 0, 0);
    const to = new Date(inicio); to.setHours(18, 59, 59, 999);
    return { from, to };
  }
  const from = new Date(inicio); from.setHours(19, 0, 0, 0);
  const to = new Date(inicio); to.setDate(to.getDate() + 1); to.setHours(6, 59, 59, 999);
  return { from, to };
}
