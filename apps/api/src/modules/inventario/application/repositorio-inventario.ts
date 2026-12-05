import type { Transaccion } from '../../../shared/base-de-datos';
import type { TipoMovimiento } from '../domain/existencias';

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

export interface Saldo {
  cantidad: string;
  minimo: string | null;
  alertado: boolean;
}

export interface Movimiento {
  id: string;
  operacionId: string;
  productoId: string;
  almacenId: string;
  otroAlmacenId: string | null;
  tipo: TipoMovimiento;
  cantidad: string;
  saldo: string;
  motivo: string;
  responsableId: string;
  revierteId: string | null;
  fecha: Date;
}

/** El kardex de un producto, con los nombres que se muestran. */
export interface Asiento extends Movimiento {
  sku: string;
  producto: string;
  almacen: string;
  otroAlmacen: string | null;
  revertido: boolean;
}

export interface FiltroProductos {
  buscar?: string;
  categoria?: string;
  activo?: boolean;
}

export interface FiltroExistencias {
  buscar?: string;
  productoId?: string;
  almacenId?: string;
  bajoMinimo?: boolean;
}

export interface FiltroMovimientos {
  productoId?: string;
  almacenId?: string;
  tipo?: TipoMovimiento;
  desde?: string;
  hasta?: string;
  /** Quien lo registró. */
  responsableId?: string;
  zonaHoraria: string;
}

export abstract class RepositorioInventario {
  abstract almacenes(trx: Transaccion): Promise<Almacen[]>;
  /** Con `bloquear`, nadie le quita ni le agrega existencias mientras tanto. */
  abstract almacen(trx: Transaccion, id: string, bloquear?: boolean): Promise<Almacen | null>;
  /** Devuelve false si el código ya existe. */
  abstract insertarAlmacen(
    trx: Transaccion,
    empresaId: string,
    almacen: Almacen,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizarAlmacen(
    trx: Transaccion,
    almacen: Almacen,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado' | 'version'>;

  abstract productos(
    trx: Transaccion,
    filtro: FiltroProductos,
    limite: number,
    desde: number,
  ): Promise<Producto[]>;
  abstract contarProductos(trx: Transaccion, filtro: FiltroProductos): Promise<number>;
  abstract producto(trx: Transaccion, id: string, bloquear?: boolean): Promise<Producto | null>;
  abstract insertarProducto(
    trx: Transaccion,
    empresaId: string,
    producto: Producto,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizarProducto(
    trx: Transaccion,
    producto: Producto,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado' | 'version'>;
  abstract tieneMovimientos(trx: Transaccion, productoId: string): Promise<boolean>;
  abstract tieneExistencias(
    trx: Transaccion,
    de: { productoId?: string; almacenId?: string },
  ): Promise<boolean>;

  /**
   * Suma al saldo con la fila bloqueada hasta confirmar. Devuelve null, sin cambiar nada, si
   * quedaría negativo (HU-029 CA2).
   */
  abstract aplicar(
    trx: Transaccion,
    empresaId: string,
    productoId: string,
    almacenId: string,
    cantidad: string,
  ): Promise<Saldo | null>;
  abstract fijarLimites(
    trx: Transaccion,
    empresaId: string,
    productoId: string,
    almacenId: string,
    limites: { minimo: string; maximo: string } | null,
  ): Promise<Saldo>;
  abstract marcarAlerta(
    trx: Transaccion,
    productoId: string,
    almacenId: string,
    alertado: boolean,
  ): Promise<void>;
  abstract existencias(
    trx: Transaccion,
    filtro: FiltroExistencias,
    limite: number,
    desde: number,
  ): Promise<Existencia[]>;
  abstract contarExistencias(trx: Transaccion, filtro: FiltroExistencias): Promise<number>;

  abstract anotar(trx: Transaccion, empresaId: string, movimiento: Movimiento): Promise<void>;
  /** Las filas de una operación, a partir de una cualquiera, con la operación reservada. */
  abstract operacionDe(trx: Transaccion, movimientoId: string): Promise<Movimiento[]>;
  abstract revertida(trx: Transaccion, operacionId: string): Promise<boolean>;
  abstract kardex(
    trx: Transaccion,
    filtro: FiltroMovimientos,
    limite: number,
    desde: number,
  ): Promise<Asiento[]>;
  abstract contarMovimientos(trx: Transaccion, filtro: FiltroMovimientos): Promise<number>;
  abstract autoresDeMovimientos(trx: Transaccion): Promise<string[]>;
  abstract registradosPor(
    trx: Transaccion,
    usuarioId: string,
  ): Promise<{ producto: string; tipo: string; motivo: string; fecha: Date }[]>;
}
