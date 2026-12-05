export interface Almacen {
  id: string;
  codigo: string;
  nombre: string;
  ubicaciones: string[];
  activo: boolean;
  version: number;
}

export interface Producto {
  id: string;
  sku: string;
  nombre: string;
  categoria: string;
  unidad: string;
  decimales: number;
  activo: boolean;
  version: number;
}

export interface Existencia {
  productoId: string;
  sku: string;
  producto: string;
  unidad: string;
  almacenId: string;
  almacen: string;
  cantidad: string;
  minimo: string | null;
  maximo: string | null;
  bajoMinimo: boolean;
}

export interface Asiento {
  id: string;
  almacen: string;
  otroAlmacen: string | null;
  tipo: string;
  cantidad: string;
  saldo: string;
  motivo: string;
  responsable: string;
  revierteId: string | null;
  revertido: boolean;
  reversible: boolean;
  fecha: string;
}

export const TIPOS_MOVIMIENTO = {
  entrada: 'Entrada',
  salida: 'Salida',
  transferencia: 'Transferencia',
  ajuste: 'Ajuste',
} as const;

export type TipoMovimiento = keyof typeof TIPOS_MOVIMIENTO;

export const nombreTipo = (tipo: string): string =>
  TIPOS_MOVIMIENTO[tipo as TipoMovimiento] ?? tipo;

export const productoNuevo = () => ({
  sku: '',
  nombre: '',
  categoria: '',
  unidad: '',
  decimales: 0,
  activo: true,
});

export interface Persona {
  id: string;
  nombre: string;
}

export interface Activo {
  id: string;
  codigo: string;
  descripcion: string;
  serie: string;
  ubicacion: string;
  responsable: Persona | null;
  estado: string;
  acciones: string[];
  version: number;
}
