import type { Transaccion } from '../../../shared/base-de-datos';
import type { Modulo } from '../../empresas';
import type { Situacion } from '../domain/suscripcion';

export interface Suscripcion {
  id: string;
  /** Nulo en las anteriores al catálogo: no tienen límites. */
  planId: string | null;
  plan: string;
  inicio: string;
  fin: string;
  situacion: Situacion;
  version: number;
}

export type AccionHistorial = 'alta' | 'renovacion' | 'cambio' | 'suspension' | 'cancelacion';

export interface Movimiento {
  suscripcionId: string;
  accion: AccionHistorial;
  plan: string;
  inicio: string;
  fin: string;
  usuarioId: string;
  fecha: Date;
}

export interface Plan {
  id: string;
  nombre: string;
  maxUsuarios: number | null;
  maxAlmacenamientoMb: number | null;
  modulos: Modulo[];
  activo: boolean;
  /** HU-071: sin precio, el plan no se paga en línea. */
  precio: number | null;
  moneda: string | null;
  /** Meses de vigencia que cubre un pago. */
  meses: number;
  version: number;
}

export interface Consumo {
  empresaId: string;
  usuariosActivos: number;
  usuariosInvitados: number;
  bytes: number;
  modulos: Modulo[];
  corte: Date;
  nivelUsuarios: number;
  nivelAlmacenamiento: number;
}

/** Datos de la plataforma: no pertenecen a ninguna empresa. */
export abstract class RepositorioPlanes {
  abstract listar(trx: Transaccion): Promise<Plan[]>;
  abstract buscar(trx: Transaccion, id: string): Promise<Plan | null>;
  /** Devuelve false si el nombre ya existe. */
  abstract insertar(trx: Transaccion, plan: Plan, actorId: string): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    plan: Plan,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'>;

  abstract consumos(trx: Transaccion): Promise<Consumo[]>;
  abstract consumo(trx: Transaccion, empresaId: string): Promise<Consumo | null>;
  abstract guardarConsumo(trx: Transaccion, consumo: Consumo): Promise<void>;
}

export interface AvisoPlataforma {
  id: string;
  empresaId: string | null;
  titulo: string;
  creada: Date;
  leidaEn: Date | null;
}

export abstract class RepositorioSuscripciones {
  /** Requiere una transacción de plataforma: empresas con una vigencia que termina pronto. */
  abstract porRevisar(trx: Transaccion, finHasta: string): Promise<string[]>;
  /** Las de la empresa en contexto, de la más reciente a la más antigua. */
  abstract deEmpresa(trx: Transaccion): Promise<Suscripcion[]>;
  /** Devuelve false si la empresa ya tiene una sin cancelar (CA2). */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    suscripcion: Suscripcion,
    actorId: string,
  ): Promise<boolean>;
  abstract anotar(trx: Transaccion, empresaId: string, movimiento: Movimiento): Promise<void>;
  /** El de la empresa en contexto, de lo más reciente a lo más antiguo. */
  abstract historial(trx: Transaccion): Promise<Movimiento[]>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    cambios: Partial<Pick<Suscripcion, 'fin' | 'situacion' | 'planId' | 'plan'>>,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;

  /** La misma clave no repite el aviso. */
  abstract avisar(
    trx: Transaccion,
    usuarioId: string,
    aviso: { empresaId: string; titulo: string; clave: string; creada: Date },
  ): Promise<boolean>;
  abstract avisos(trx: Transaccion, usuarioId: string): Promise<AvisoPlataforma[]>;
  abstract marcarLeidos(trx: Transaccion, usuarioId: string, ahora: Date): Promise<void>;
}

export type EstadoPaquete = 'Pendiente' | 'Lista' | 'Fallida' | 'Vencida' | 'Anulada';

export interface Paquete {
  id: string;
  empresaId: string;
  correo: string;
  telefono: string;
  solicitudRecibidaEn: Date;
  llamadaConfirmadaEn: Date;
  verificadoPor: string;
  estado: EstadoPaquete;
  intentos: number;
  claveArchivo: string | null;
  expiraEn: Date | null;
  fechaCreacion: Date;
}

export interface CambiosPaquete {
  estado?: EstadoPaquete;
  intentos?: number;
  claveArchivo?: string | null;
  tokenHash?: Buffer | null;
  expiraEn?: Date | null;
}

export abstract class RepositorioPaquetes {
  /** Requiere una transacción de plataforma: empresas con algo que generar o retirar. */
  abstract conTrabajo(trx: Transaccion, ahora: Date): Promise<string[]>;
  abstract insertar(trx: Transaccion, paquete: Paquete): Promise<void>;
  /** Los de la empresa en contexto, del más reciente al más antiguo. */
  abstract deEmpresa(trx: Transaccion, empresaId: string): Promise<Paquete[]>;
  abstract actualizar(trx: Transaccion, id: string, cambios: CambiosPaquete): Promise<void>;
  abstract reclamar(trx: Transaccion, ahora: Date, reservaHasta: Date): Promise<Paquete | null>;
  abstract vencidos(trx: Transaccion, ahora: Date): Promise<Paquete[]>;
  /** Requiere una transacción de plataforma: el enlace no dice de qué empresa es. */
  abstract porToken(trx: Transaccion, tokenHash: Buffer): Promise<Paquete | null>;

  /**
   * Todo lo que la empresa en contexto tiene en cada tabla operativa. `conInternas` añade las
   * de funcionamiento, que no se entregan pero sí tienen archivos que borrar.
   */
  abstract volcar(
    trx: Transaccion,
    conInternas?: boolean,
  ): Promise<Map<string, Record<string, unknown>[]>>;

  abstract retencion(trx: Transaccion): Promise<number>;
  abstract fijarRetencion(trx: Transaccion, anios: number, actorId: string): Promise<void>;
  /** Devuelve false si la empresa en contexto todavía no cumple su retención. */
  abstract depurar(trx: Transaccion, ahora: Date): Promise<boolean>;
}
