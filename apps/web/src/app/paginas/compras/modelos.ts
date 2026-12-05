/** Compras (HU-023 a HU-025) y centros de costo (HU-061), tal como los entrega la API. */

export interface CentroCosto {
  id: string;
  codigo: string;
  nombre: string;
  areaId: string;
  area: string;
  activo: boolean;
  version: number;
}

export type ClaseLinea = 'bien' | 'servicio';

export const CLASES: Record<ClaseLinea, string> = { bien: 'Bien', servicio: 'Servicio' };

/** Línea de una solicitud de compra, tal como la edita la pantalla. */
export interface LineaEdicion {
  id?: string;
  clase: ClaseLinea;
  descripcion: string;
  cantidad: string;
  unidad: string;
  precio: string;
  tasa: string;
}

export const lineaVacia = (): LineaEdicion => ({
  clase: 'bien',
  descripcion: '',
  cantidad: '',
  unidad: 'unidad',
  precio: '',
  tasa: '18',
});

export interface Proveedor {
  id: string;
  razonSocial: string;
  identificador: string;
  pais: string;
  rubro: string;
  contactoNombre: string;
  contactoCorreo: string;
  contactoTelefono: string;
  condicionesPago: string;
  /** Enmascarada. */
  cuenta: string | null;
  activo: boolean;
  version: number;
}

export const ESTADOS_ORDEN = [
  'Borrador',
  'Emitida',
  'Recibida parcial',
  'Recibida completa',
  'Anulada',
  'Cerrada con saldo pendiente',
] as const;

export interface LineaOrden {
  lineaSolicitud: string;
  numero: number;
  clase: ClaseLinea;
  descripcion: string;
  unidad: string;
  cantidad: string;
  precio: string;
  tasa: string;
  recibida: string;
  total: string;
  porRecibir: string;
}

export interface Recepcion {
  id: string;
  fecha: string;
  observaciones: string;
  registradoPor: { id: string; nombre: string };
  lineas: { numero: number; cantidad: string; producto: string | null; almacen: string | null }[];
}

export interface Orden {
  id: string;
  codigo: string;
  estado: (typeof ESTADOS_ORDEN)[number];
  solicitud: { id: string; codigo: string };
  proveedor: { id: string; nombre: string; identificador: string };
  moneda: string;
  tipoCambio: string | null;
  total: string;
  totalBase: string;
  observaciones: string;
  motivo: string | null;
  emitidaEn: string | null;
  fechaCreacion: string;
  creadoPor: { id: string; nombre: string };
  version: number;
  lineas: LineaOrden[];
  acciones: {
    editar: boolean;
    emitir: boolean;
    anular: boolean;
    cerrar: boolean;
    recibir: boolean;
  };
  /** Solo en el detalle. */
  recepciones?: Recepcion[];
}

export interface Cotizacion {
  id: string;
  proveedor: { id: string; nombre: string };
  estado: 'Solicitada' | 'Recibida' | 'Elegida';
  precio: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  precioBase: string | null;
  plazoDias: number | null;
  condiciones: string;
  vigenteHasta: string | null;
  justificacion: string | null;
  version: number;
  vencida: boolean;
  adjuntos: number;
  menorPrecio: boolean;
  menorPlazo: boolean;
  exigeJustificacion: boolean;
  acciones: { registrar: boolean; elegir: boolean };
}

export interface Comparacion {
  solicitud: { id: string; codigo: string; asunto: string; estado: string };
  monedaBase: string;
  comparable: boolean;
  puedeSolicitar: boolean;
  cotizaciones: Cotizacion[];
}

export interface CompraDisponible {
  id: string;
  codigo: string;
  asunto: string;
  moneda: string;
  tipoCambio: string | null;
  total: string;
  lineas: {
    id: string;
    clase: ClaseLinea;
    descripcion: string;
    unidad: string;
    cantidad: string;
    precio: string;
    tasa: string;
    pendiente: string;
  }[];
}
