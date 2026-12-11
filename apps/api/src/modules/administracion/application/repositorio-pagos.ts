import type { Transaccion } from '../../../shared/base-de-datos';

export type EstadoPago = 'pendiente' | 'pagado' | 'fallido' | 'expirado';

export interface Pago {
  id: string;
  suscripcionId: string;
  plan: string;
  monto: number;
  moneda: string;
  meses: number;
  origen: 'manual' | 'automatico';
  estado: EstadoPago;
  proveedor: string;
  sesionExterna: string | null;
  /** El fin de suscripción que este pago renueva. */
  cicloFin: string;
  guardarMetodo: boolean;
  intentos: number;
  proximoIntento: Date | null;
  primerFallo: Date | null;
  ultimoError: string | null;
  suspendio: boolean;
  creadoPor: string;
  fechaCreacion: Date;
  fechaPago: Date | null;
}

export interface MetodoGuardado {
  proveedor: string;
  referencia: string;
  etiqueta: string;
  creadoPor: string;
  fecha: Date;
}

export type CambiosPago = Partial<
  Pick<
    Pago,
    | 'estado'
    | 'sesionExterna'
    | 'intentos'
    | 'proximoIntento'
    | 'primerFallo'
    | 'ultimoError'
    | 'suspendio'
    | 'fechaPago'
  >
>;

export abstract class RepositorioPagos {
  abstract insertar(trx: Transaccion, empresaId: string, pago: Pago): Promise<void>;
  /** Con bloqueo: dos eventos del mismo pago no se procesan a la vez. */
  abstract buscar(trx: Transaccion, id: string): Promise<Pago | null>;
  abstract actualizar(trx: Transaccion, id: string, cambios: CambiosPago): Promise<void>;
  /** De la empresa en contexto, del más reciente al más antiguo. */
  abstract recientes(trx: Transaccion, limite: number): Promise<Pago[]>;
  /** Marca como expirados los pendientes de una suscripción; no pueden pagarse dos veces. */
  abstract expirarPendientes(trx: Transaccion, suscripcionId: string): Promise<void>;
  /** Un ciclo se cobra una sola vez en forma automática; los fallos se reintentan en el mismo pago. */
  abstract automaticoDeCiclo(
    trx: Transaccion,
    suscripcionId: string,
    cicloFin: string,
  ): Promise<Pago | null>;
  /** Devuelve false si otro proceso ya lo creó (índice único por ciclo). */
  abstract insertarAutomatico(trx: Transaccion, empresaId: string, pago: Pago): Promise<boolean>;
  /** Pagos automáticos fallidos con reintento vencido. */
  abstract porReintentar(trx: Transaccion, ahora: Date): Promise<Pago[]>;
  /** Pagos automáticos fallidos sin reintentos pendientes: son los que pueden suspender. */
  abstract fallidosAbiertos(trx: Transaccion): Promise<Pago[]>;
  abstract conSuspension(trx: Transaccion): Promise<Pago[]>;

  abstract metodo(trx: Transaccion): Promise<MetodoGuardado | null>;
  abstract guardarMetodo(
    trx: Transaccion,
    empresaId: string,
    metodo: MetodoGuardado,
  ): Promise<void>;
  abstract quitarMetodo(trx: Transaccion): Promise<void>;
  abstract renovacionAutomatica(trx: Transaccion, suscripcionId: string): Promise<boolean>;
  abstract fijarRenovacionAutomatica(
    trx: Transaccion,
    suscripcionId: string,
    valor: boolean,
  ): Promise<void>;

  // Datos de plataforma: el webhook llega sin sesión.
  abstract registrarSesion(
    trx: Transaccion,
    sesion: {
      proveedor: string;
      sesionExterna: string;
      empresaId: string;
      pagoId: string;
      creada: Date;
    },
  ): Promise<void>;
  abstract sesion(
    trx: Transaccion,
    proveedor: string,
    sesionExterna: string,
  ): Promise<{ empresaId: string; pagoId: string } | null>;
  /** CA2: devuelve false si el evento ya se procesó, también si otro lo está procesando. */
  abstract registrarEvento(
    trx: Transaccion,
    evento: {
      proveedor: string;
      eventoId: string;
      tipo: string;
      empresaId: string;
      recibido: Date;
    },
  ): Promise<boolean>;
}
