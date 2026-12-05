/** HU-036: tareas y sus transiciones (sección 4.2). */
export const PRIORIDADES = ['Baja', 'Media', 'Alta'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

export const ESTADOS_TAREA = ['Pendiente', 'En progreso', 'Completada', 'Cancelada'] as const;
export type EstadoTarea = (typeof ESTADOS_TAREA)[number];

/** Sección 2.2, "procesos abiertos". */
export const TAREAS_ABIERTAS: readonly EstadoTarea[] = ['Pendiente', 'En progreso'];

export const ACCIONES_TAREA = ['iniciar', 'completar', 'cancelar', 'reabrir'] as const;
export type AccionTarea = (typeof ACCIONES_TAREA)[number];

const TRANSICIONES: Record<AccionTarea, { desde: readonly EstadoTarea[]; hacia: EstadoTarea }> = {
  iniciar: { desde: ['Pendiente'], hacia: 'En progreso' },
  completar: { desde: ['En progreso'], hacia: 'Completada' },
  cancelar: { desde: TAREAS_ABIERTAS, hacia: 'Cancelada' },
  reabrir: { desde: ['Completada'], hacia: 'En progreso' },
};

/** El estado al que lleva la acción, o null si no se admite desde el actual. */
export function transicion(estado: EstadoTarea, accion: AccionTarea): EstadoTarea | null {
  const { desde, hacia } = TRANSICIONES[accion];
  return desde.includes(estado) ? hacia : null;
}

export const abierta = (estado: EstadoTarea): boolean => TAREAS_ABIERTAS.includes(estado);

/** CA5: pasada la fecha límite sin terminar. `hoy` en la zona de la empresa. */
export const vencida = (
  { estado, fechaLimite }: { estado: EstadoTarea; fechaLimite: string },
  hoy: string,
): boolean => abierta(estado) && fechaLimite < hoy;

export type Cumplimiento = 'A tiempo' | 'Con retraso' | 'Vencida' | 'En plazo' | 'No aplica';

/** HU-084 CA1: `completada` es el día en que se terminó, en la zona de la empresa. */
export function cumplimiento(
  tarea: { estado: EstadoTarea; fechaLimite: string; completada: string | null },
  hoy: string,
): Cumplimiento {
  if (tarea.estado === 'Cancelada') return 'No aplica';
  if (tarea.estado === 'Completada') {
    return (tarea.completada ?? hoy) <= tarea.fechaLimite ? 'A tiempo' : 'Con retraso';
  }
  return vencida(tarea, hoy) ? 'Vencida' : 'En plazo';
}
