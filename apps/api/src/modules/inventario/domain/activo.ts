/** HU-030: estados de un activo según la sección 4.2. */

export const ESTADOS_ACTIVO = [
  'Disponible',
  'Asignado',
  'En mantenimiento',
  'Dado de baja',
] as const;
export type EstadoActivo = (typeof ESTADOS_ACTIVO)[number];

export const ACCIONES_ACTIVO = [
  'asignar',
  'devolver',
  'mantenimiento',
  'finalizar',
  'baja',
] as const;
export type AccionActivo = (typeof ACCIONES_ACTIVO)[number];

export const TIPOS_MANTENIMIENTO = ['preventivo', 'correctivo'] as const;
export type TipoMantenimiento = (typeof TIPOS_MANTENIMIENTO)[number];

const ORIGENES: Record<AccionActivo, EstadoActivo[]> = {
  asignar: ['Disponible'],
  devolver: ['Asignado'],
  mantenimiento: ['Disponible', 'Asignado'],
  finalizar: ['En mantenimiento'],
  baja: ['Disponible'],
};

/** El estado al que lleva la acción, o null si no se admite desde el actual. */
export function destino(
  estado: EstadoActivo,
  accion: AccionActivo,
  conResponsable: boolean,
): EstadoActivo | null {
  if (!ORIGENES[accion].includes(estado)) return null;
  switch (accion) {
    case 'asignar':
      return 'Asignado';
    case 'devolver':
      return 'Disponible';
    case 'mantenimiento':
      return 'En mantenimiento';
    case 'finalizar':
      // Quien lo tenía antes del mantenimiento lo sigue teniendo.
      return conResponsable ? 'Asignado' : 'Disponible';
    case 'baja':
      return 'Dado de baja';
  }
}
