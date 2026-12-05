import type { Transaccion } from '../../../shared/base-de-datos';
import type {
  AccionRegla,
  Condicion,
  EntidadRegla,
  EstadoEjecucion,
  EventoRegla,
} from '../domain/regla';

export interface Regla {
  id: string;
  nombre: string;
  entidad: EntidadRegla;
  evento: EventoRegla;
  condiciones: Condicion[];
  accion: AccionRegla;
  activa: boolean;
  /** Con sus permisos se ejecuta la acción (HU-038 CA4). */
  autorId: string;
  version: number;
}

export interface Ejecucion {
  id: string;
  reglaId: string;
  regla: string;
  eventoId: string;
  entidad: EntidadRegla;
  entidadId: string;
  datos: Record<string, string | null>;
  nivel: number;
  estado: EstadoEjecucion;
  intentos: number;
  error: string | null;
  creada: Date;
  terminada: Date | null;
}

export type EjecucionNueva = Pick<
  Ejecucion,
  | 'reglaId'
  | 'eventoId'
  | 'entidad'
  | 'entidadId'
  | 'datos'
  | 'nivel'
  | 'estado'
  | 'error'
  | 'creada'
>;

export interface Resultado {
  estado: EstadoEjecucion;
  intentos: number;
  error: string | null;
  proximo: Date;
  terminada: Date | null;
}

export interface FiltroEjecuciones {
  reglaId?: string;
  estado?: EstadoEjecucion;
}

export abstract class RepositorioAutomatizaciones {
  abstract reglas(trx: Transaccion): Promise<Regla[]>;
  abstract regla(trx: Transaccion, id: string, bloquear?: boolean): Promise<Regla | null>;
  abstract activas(trx: Transaccion, entidad: EntidadRegla, evento: EventoRegla): Promise<Regla[]>;
  /** False si ya hay otra regla con ese nombre. */
  abstract insertarRegla(
    trx: Transaccion,
    empresaId: string,
    regla: Regla,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizarRegla(
    trx: Transaccion,
    regla: Regla,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract nombreEnUso(trx: Transaccion, nombre: string, exceptoId: string): Promise<boolean>;
  /** No repite la pareja regla y evento (HU-039 CA2). */
  abstract encolar(trx: Transaccion, empresaId: string, nueva: EjecucionNueva): Promise<void>;
  /** Pendientes vencidas, reservadas frente a otras instancias. */
  abstract reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Ejecucion[]>;
  abstract resolver(trx: Transaccion, id: string, resultado: Resultado): Promise<void>;
  abstract ejecucion(trx: Transaccion, id: string, bloquear?: boolean): Promise<Ejecucion | null>;
  abstract ejecuciones(
    trx: Transaccion,
    filtro: FiltroEjecuciones,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Ejecucion[]; total: number }>;
}
