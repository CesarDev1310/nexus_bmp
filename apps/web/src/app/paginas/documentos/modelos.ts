/** Repositorio documental (HU-063), tal como lo entrega la API. */

export type EntidadTipo = 'empresa' | 'area' | 'solicitud' | 'orden';

export const ENTIDADES_DOCUMENTO: Record<EntidadTipo, string> = {
  empresa: 'Empresa',
  area: 'Área',
  solicitud: 'Solicitud',
  orden: 'Orden de compra',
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
  versiones: VersionDocumento[];
  acciones: { editar: boolean; eliminar: boolean };
}
