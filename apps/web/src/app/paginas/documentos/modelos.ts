/** Repositorio documental (HU-063), tal como lo entrega la API. */

export type EntidadTipo = 'empresa' | 'area' | 'solicitud' | 'orden' | 'cotizacion';

export const ENTIDADES_DOCUMENTO: Record<EntidadTipo, string> = {
  empresa: 'Empresa',
  area: 'Área',
  solicitud: 'Solicitud',
  orden: 'Orden de compra',
  cotizacion: 'Cotización',
};

export interface VersionDocumento {
  id: string;
  numero: number;
  nombreArchivo: string;
  tamano: number;
  analisis: 'Pendiente' | 'Limpio' | 'Infectado';
  autor: { id: string; nombre: string };
  fecha: string;
}

export interface Documento {
  id: string;
  nombre: string;
  categoria: string;
  etiquetas: string[];
  sensible: boolean;
  entidadTipo: EntidadTipo;
  entidadId: string;
  version: number;
  creadoPor: { id: string; nombre: string };
  fechaCreacion: string;
  /** Día `AAAA-MM-DD`; sin él, no vence. */
  venceEl: string | null;
  anticipacionDias: number;
  responsables: string[];
  versiones: VersionDocumento[];
  acciones: { editar: boolean; eliminar: boolean };
}
