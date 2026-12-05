import type { Referencia } from '../solicitudes/modelos';

export const ESTADOS_GASTO = [
  'Borrador',
  'En revisión',
  'Observado',
  'Aprobado',
  'Rechazado',
  'Anulado',
] as const;

export interface Gasto {
  id: string;
  codigo: string | null;
  asunto: string;
  estado: string;
  fecha: string | null;
  categoria: Referencia | null;
  tipo: string | null;
  area: Referencia | null;
  centroCosto: Referencia | null;
  proveedor: string | null;
  numeroComprobante: string | null;
  importe: string | null;
  moneda: string | null;
  importeBase: string | null;
  responsable: Referencia;
  version: number;
}

export interface DetalleGasto extends Gasto {
  duplicados: { id: string; codigo: string | null; estado: string; fecha: string | null }[];
  acciones: { anular: boolean };
}

export interface OpcionesGasto {
  categorias: (Referencia & { tipo: string })[];
  areas: Referencia[];
  centros: (Referencia & { codigo: string })[];
}

export interface ElementoCatalogo {
  id: string;
  clase: 'tipo' | 'categoria';
  nombre: string;
  tipoId: string | null;
  activo: boolean;
  version: number;
}

/** Lo que se muestra de una fecha `AAAA-MM-DD`, sin pasar por zonas horarias. */
export const dia = (fecha: string | null): string =>
  fecha ? fecha.split('-').reverse().join('/') : '—';
