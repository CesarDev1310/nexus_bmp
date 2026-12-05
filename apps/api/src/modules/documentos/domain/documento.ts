/** Repositorio documental (HU-063). */
export const ENTIDADES_DOCUMENTO = ['empresa', 'area', 'solicitud', 'orden'] as const;
export type EntidadTipo = (typeof ENTIDADES_DOCUMENTO)[number];

export const MAXIMO_ETIQUETAS = 10;
export const MAXIMO_ETIQUETA = 30;
export const MAXIMO_CATEGORIA = 60;

export type Analisis = 'Pendiente' | 'Limpio' | 'Infectado';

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
