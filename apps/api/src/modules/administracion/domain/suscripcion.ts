/** HU-007: estados de la sección 4.2. Las fechas son días `AAAA-MM-DD` de la empresa. */
export const ESTADOS_SUSCRIPCION = [
  'Activa',
  'Por vencer',
  'Vencida',
  'Suspendida',
  'Cancelada',
] as const;
export type EstadoSuscripcion = (typeof ESTADOS_SUSCRIPCION)[number];

export const DIAS_DE_AVISO = 30;

export type Situacion = 'Suspendida' | 'Cancelada' | null;
export type AccionSuscripcion = 'renovar' | 'suspender' | 'cancelar';

export function restarDias(dia: string, dias: number): string {
  const fecha = new Date(`${dia}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - dias);
  return fecha.toISOString().slice(0, 10);
}

/** Lo decidido pesa más que las fechas; el día de fin todavía está vigente. */
export function estadoDe(
  suscripcion: { situacion: Situacion; fin: string },
  hoy: string,
): EstadoSuscripcion {
  if (suscripcion.situacion) return suscripcion.situacion;
  if (hoy > suscripcion.fin) return 'Vencida';
  return hoy >= restarDias(suscripcion.fin, DIAS_DE_AVISO) ? 'Por vencer' : 'Activa';
}

const DESDE: Record<AccionSuscripcion, readonly EstadoSuscripcion[]> = {
  renovar: ['Por vencer', 'Vencida', 'Suspendida'],
  suspender: ['Activa', 'Por vencer'],
  cancelar: ['Activa', 'Por vencer', 'Vencida', 'Suspendida'],
};

export function permitida(accion: AccionSuscripcion, estado: EstadoSuscripcion): boolean {
  return DESDE[accion].includes(estado);
}
