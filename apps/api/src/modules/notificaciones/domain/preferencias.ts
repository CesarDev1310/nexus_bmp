/** HU-064: matriz de la sección 5 vista desde las preferencias de cada persona. */

export const TIPOS_AVISO = [
  'por_aprobar',
  'aprobada',
  'rechazada',
  'observada',
  'vencida',
  'sin_aprobador',
  'reasignada',
  'delegada',
  'anulada',
] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];

/** Canales elegidos para un evento. */
export interface Canales {
  interna: boolean;
  correo: boolean;
}

export interface Evento extends Canales {
  evento: string;
  obligatorio: boolean;
}

/** CA2: se envían siempre, solo por correo, desde la gestión de identidad. */
export const EVENTOS_OBLIGATORIOS: readonly Evento[] = [
  'invitacion',
  'recuperacion',
  'seguridad',
].map((evento) => ({ evento, interna: false, correo: true, obligatorio: true }));

export function preferenciasDe(elegidas: Map<string, Canales>): Evento[] {
  return [
    ...TIPOS_AVISO.map((evento) => ({
      evento,
      interna: elegidas.get(evento)?.interna ?? true,
      correo: elegidas.get(evento)?.correo ?? true,
      obligatorio: false,
    })),
    ...EVENTOS_OBLIGATORIOS,
  ];
}
