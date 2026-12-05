import type { Transaccion } from '../../../shared/base-de-datos';
import type { EstadoActivo, TipoMantenimiento } from '../domain/activo';

export interface Activo {
  id: string;
  codigo: string;
  descripcion: string;
  serie: string;
  ubicacion: string;
  responsableId: string | null;
  estado: EstadoActivo;
  version: number;
}

export interface EventoActivo {
  accion: string;
  estado: EstadoActivo;
  responsableId: string | null;
  comentario: string;
  usuarioId: string;
  fecha: Date;
}

export interface Mantenimiento {
  id: string;
  tipo: TipoMantenimiento;
  fecha: string;
  detalle: string;
  costo: string;
  registradoPor: string;
  fechaRegistro: Date;
}

export interface FiltroActivos {
  buscar?: string;
  estado?: EstadoActivo;
  responsableId?: string;
  /** Solo lo que tienen estas personas: las de un área. */
  delArea?: string[];
  /** Periodo por fecha de alta, en la zona de la empresa. */
  desde?: string;
  hasta?: string;
  zonaHoraria?: string;
}

/** Null: toda la empresa. Con lista: solo lo que tienen esas personas. */
export type ResponsablesVisibles = string[] | null;

export abstract class RepositorioActivos {
  abstract listar(
    trx: Transaccion,
    visibles: ResponsablesVisibles,
    filtro: FiltroActivos,
    limite: number,
    desde: number,
  ): Promise<Activo[]>;
  abstract contar(
    trx: Transaccion,
    visibles: ResponsablesVisibles,
    filtro: FiltroActivos,
  ): Promise<number>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Activo | null>;
  /** Devuelve false si el código ya existe. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    activo: Activo,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    activo: Activo,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado'>;
  abstract anotar(
    trx: Transaccion,
    empresaId: string,
    activoId: string,
    evento: EventoActivo,
  ): Promise<void>;
  abstract eventos(trx: Transaccion, activoId: string): Promise<EventoActivo[]>;
  abstract registrarMantenimiento(
    trx: Transaccion,
    empresaId: string,
    activoId: string,
    mantenimiento: Mantenimiento,
  ): Promise<void>;
  abstract mantenimientos(trx: Transaccion, activoId: string): Promise<Mantenimiento[]>;
  /** Los responsables de los activos visibles, sin repetir. */
  abstract responsables(trx: Transaccion, visibles: ResponsablesVisibles): Promise<string[]>;
  abstract asignadosA(trx: Transaccion, usuarioId: string): Promise<Activo[]>;
}
