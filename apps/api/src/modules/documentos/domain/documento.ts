/** Repositorio documental (HU-063). */
export const ENTIDADES_DOCUMENTO = ['empresa', 'area', 'solicitud', 'orden', 'cotizacion'] as const;
export type EntidadTipo = (typeof ENTIDADES_DOCUMENTO)[number];

export const MAXIMO_ETIQUETAS = 10;
export const MAXIMO_ETIQUETA = 30;
export const MAXIMO_CATEGORIA = 60;

export type Analisis = 'Pendiente' | 'Limpio' | 'Infectado';

/** HU-035 CA1. */
export const ANTICIPACION_POR_DEFECTO = 30;
export const MAXIMO_ANTICIPACION = 365;
export const MAXIMO_RESPONSABLES = 10;

export interface Vencimiento {
  /** Día `AAAA-MM-DD`; sin él, el documento no vence. */
  venceEl: string | null;
  anticipacionDias: number;
  responsables: string[];
}

export type AvisoDeVencimiento = 'anticipacion' | 'vencido';

export interface Documento {
  id: string;
  nombre: string;
  categoria: string;
  etiquetas: string[];
  entidadTipo: EntidadTipo;
  entidadId: string;
  areaId: string | null;
  sensible: boolean;
  estado: 'Activo' | 'Eliminado';
  creadoPor: string;
  fechaCreacion: Date;
  version: number;
  venceEl: string | null;
  anticipacionDias: number;
  responsables: string[];
  avisadoAnticipacion: boolean;
  avisadoVencido: boolean;
}

export interface VersionDocumento {
  id: string;
  documentoId: string;
  numero: number;
  nombreArchivo: string;
  tipo: string;
  tamano: number;
  clave: string;
  sha256: string;
  analisis: Analisis;
  intentos: number;
  autorId: string;
  fechaCreacion: Date;
}

/** Sin vacías ni repetidas y en minúsculas, para que la búsqueda no dependa de cómo se escribió. */
export function etiquetasLimpias(etiquetas: string[]): string[] {
  return [...new Set(etiquetas.map((e) => e.trim().toLocaleLowerCase('es')).filter(Boolean))];
}

/**
 * HU-035 CA2: un aviso al entrar en la anticipación y otro al vencer. Lo ya vencido solo avisa
 * como vencido. `limite` es el día de hoy más la anticipación.
 */
export function avisoPendiente(
  d: Pick<Documento, 'venceEl' | 'avisadoAnticipacion' | 'avisadoVencido'>,
  hoy: string,
  limite: string,
): AvisoDeVencimiento | null {
  if (!d.venceEl) return null;
  if (d.venceEl <= hoy) return d.avisadoVencido ? null : 'vencido';
  return d.venceEl <= limite && !d.avisadoAnticipacion ? 'anticipacion' : null;
}
