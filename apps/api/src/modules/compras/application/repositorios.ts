import type { Transaccion } from '../../../shared/base-de-datos';
import type { Cotizacion } from '../domain/cotizacion';
import type { EstadoOrden, LineaOrden, Orden, OrdenConLineas } from '../domain/orden';
import type { DatosProveedor, Proveedor } from '../domain/proveedor';

export type Guardado = 'ok' | 'version' | 'duplicado';

/** La cuenta tal como se guarda: cifrada y con sus últimos dígitos aparte. */
export interface CuentaGuardada {
  cifrada: Buffer | null;
  final: string | null;
}

export interface FiltroProveedores {
  buscar?: string;
  activo?: boolean;
}

export abstract class RepositorioProveedores {
  abstract listar(
    trx: Transaccion,
    filtro: FiltroProveedores,
    limite: number,
    desplazamiento: number,
  ): Promise<{ proveedores: Proveedor[]; total: number }>;
  abstract buscar(trx: Transaccion, id: string): Promise<Proveedor | null>;
  abstract varios(trx: Transaccion, ids: string[]): Promise<Proveedor[]>;
  /** Devuelve false si el identificador ya existe en ese país. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosProveedor,
    cuenta: CuentaGuardada,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  /** Sin `cuenta` se conserva la guardada. */
  abstract actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosProveedor,
    cuenta: CuentaGuardada | undefined,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado>;
}

/** Qué órdenes alcanza una persona, según las solicitudes de las que salen. */
export interface VisibilidadOrdenes {
  usuarioId: string;
  todaLaEmpresa: boolean;
  areas: string[];
}

export interface FiltroOrdenes {
  buscar?: string;
  estado?: EstadoOrden;
  proveedorId?: string;
  solicitudId?: string;
}

export type CambiosOrden = Partial<
  Pick<
    Orden,
    | 'proveedorId'
    | 'estado'
    | 'moneda'
    | 'tipoCambio'
    | 'total'
    | 'totalBase'
    | 'observaciones'
    | 'motivo'
    | 'emitidaEn'
  >
>;

/** Una orden con lo que su solicitud aporta a la visibilidad. */
export type OrdenVisible = OrdenConLineas & {
  solicitudCodigo: string;
  solicitanteId: string;
  areaId: string | null;
};

export interface RecepcionNueva {
  id: string;
  ordenId: string;
  fecha: string;
  observaciones: string;
  registradoPor: string;
  fechaRegistro: Date;
  lineas: {
    numero: number;
    cantidad: string;
    productoId: string | null;
    almacenId: string | null;
  }[];
  acumulado: Map<number, string>;
}

export interface RecepcionGuardada {
  id: string;
  fecha: string;
  observaciones: string;
  registradoPor: string;
  fechaRegistro: Date;
  lineas: {
    numero: number;
    cantidad: string;
    producto: string | null;
    almacen: string | null;
  }[];
}

export type CambiosCotizacion = Partial<
  Pick<
    Cotizacion,
    | 'estado'
    | 'precio'
    | 'moneda'
    | 'tipoCambio'
    | 'precioBase'
    | 'plazoDias'
    | 'condiciones'
    | 'vigenteHasta'
    | 'justificacion'
  >
>;

export abstract class RepositorioCotizaciones {
  /** De la solicitada primero a la última. */
  abstract deSolicitud(trx: Transaccion, solicitudId: string): Promise<Cotizacion[]>;
  abstract buscar(trx: Transaccion, id: string): Promise<Cotizacion | null>;
  /** Devuelve false si ese proveedor ya tiene una para la solicitud. */
  abstract insertar(trx: Transaccion, empresaId: string, cotizacion: Cotizacion): Promise<boolean>;
  /** Aplica los cambios e incrementa la versión. Quien llama ya bloqueó la solicitud. */
  abstract actualizar(
    trx: Transaccion,
    id: string,
    cambios: CambiosCotizacion,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
}

export abstract class RepositorioOrdenes {
  abstract listar(
    trx: Transaccion,
    visibilidad: VisibilidadOrdenes,
    filtro: FiltroOrdenes,
    limite: number,
    desplazamiento: number,
  ): Promise<{ ordenes: OrdenVisible[]; total: number }>;
  /** `bloquear` serializa los cambios de la misma orden. */
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<OrdenVisible | null>;
  abstract deSolicitudes(trx: Transaccion, solicitudIds: string[]): Promise<OrdenConLineas[]>;
  abstract insertar(trx: Transaccion, empresaId: string, orden: OrdenConLineas): Promise<void>;
  /** Aplica los cambios e incrementa la versión. Quien llama ya bloqueó la fila. */
  abstract actualizar(
    trx: Transaccion,
    id: string,
    cambios: CambiosOrden,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract reemplazarLineas(
    trx: Transaccion,
    empresaId: string,
    ordenId: string,
    lineas: LineaOrden[],
  ): Promise<void>;
  abstract contar(trx: Transaccion, estados: readonly EstadoOrden[]): Promise<number>;
  /** Guarda la recepción y deja en cada línea de la orden lo recibido en total. */
  abstract insertarRecepcion(
    trx: Transaccion,
    empresaId: string,
    recepcion: RecepcionNueva,
  ): Promise<void>;
  /** De la más antigua a la más reciente. */
  abstract recepciones(trx: Transaccion, ordenId: string): Promise<RecepcionGuardada[]>;
  abstract hayAlguna(trx: Transaccion): Promise<boolean>;
}
