/** HU-065 CA1: qué se puede recordar, cada cuánto y cuántas veces. */
export const EVENTOS_RECORDABLES = [
  'por_aprobar',
  'vencida',
  'tarea_vencida',
  'documento_por_vencer',
] as const;
export type EventoRecordable = (typeof EVENTOS_RECORDABLES)[number];

export const MAXIMO_HORAS = 720;
export const MAXIMO_RECORDATORIOS = 10;

export interface ReglaRecordatorio {
  evento: EventoRecordable;
  cadaHoras: number;
  maximo: number;
}

export interface Enviados {
  enviados: number;
  ultimo: Date;
}

/** `desde` es cuándo se avisó por primera vez. */
export function toca(
  regla: ReglaRecordatorio,
  hechos: Enviados | undefined,
  desde: Date,
  ahora: Date,
): boolean {
  if ((hechos?.enviados ?? 0) >= regla.maximo) return false;
  const anterior = hechos?.ultimo ?? desde;
  return ahora.getTime() - anterior.getTime() >= regla.cadaHoras * 3_600_000;
}
