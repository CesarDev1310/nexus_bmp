import type { Transaccion } from '../../../shared/base-de-datos';
import type { ConsultaPaginada } from '../../../shared/paginacion';

export type TipoInteraccion = 'consulta' | 'resumen';
export type ResultadoInteraccion = 'respondida' | 'sin_informacion' | 'rechazada' | 'error';

export interface FuenteRegistrada {
  tipo: string;
  id: string;
  titulo: string;
  enlace: string;
  /** Falso: se envió al proveedor como contexto, pero la respuesta no se apoyó en ella. */
  citada: boolean;
}

export interface Interaccion {
  id: string;
  usuarioId: string;
  fecha: Date;
  tipo: TipoInteraccion;
  consulta: string;
  respuesta: string;
  fuentes: FuenteRegistrada[];
  resultado: ResultadoInteraccion;
  proveedor: string;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

export interface FiltroInteracciones {
  usuarioId?: string;
  tipo?: TipoInteraccion;
  resultado?: ResultadoInteraccion;
  desde?: Date;
  hasta?: Date;
}

export type EstadoAnomalia = 'pendiente' | 'confirmada' | 'descartada';

export interface Anomalia {
  id: string;
  regla: string;
  modulo: string;
  entidadTipo: string;
  entidadId: string;
  titulo: string;
  criterio: string;
  valor: number;
  referencia: number;
  moneda: string | null;
  enlace: string;
  detectada: Date;
  estado: EstadoAnomalia;
  revisadaPor: string | null;
  revisadaEn: Date | null;
  nota: string | null;
  version: number;
}

export interface FiltroAnomalias {
  estado?: EstadoAnomalia;
  modulos: string[];
}

export abstract class RepositorioIA {
  abstract configuracion(
    trx: Transaccion,
  ): Promise<{ habilitado: boolean; ultimoAnalisis: Date | null }>;
  abstract guardarConfiguracion(
    trx: Transaccion,
    empresaId: string,
    habilitado: boolean,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract marcarAnalisis(trx: Transaccion, empresaId: string, ahora: Date): Promise<void>;

  abstract insertarInteraccion(
    trx: Transaccion,
    empresaId: string,
    interaccion: Interaccion & { correlacionId: string },
  ): Promise<void>;
  /** Cuántas llamadas al modelo hizo la persona desde ese instante. */
  abstract usoDesde(trx: Transaccion, usuarioId: string, desde: Date): Promise<number>;
  abstract listarInteracciones(
    trx: Transaccion,
    filtro: FiltroInteracciones,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Interaccion[]; total: number }>;
  abstract buscarInteraccion(trx: Transaccion, id: string): Promise<Interaccion | null>;
  abstract interaccionesDe(
    trx: Transaccion,
    usuarioId: string,
    limite: number,
  ): Promise<Interaccion[]>;

  /** Devuelve las que no existían: la misma regla no repite el mismo registro. */
  abstract insertarAnomalias(
    trx: Transaccion,
    empresaId: string,
    anomalias: (Omit<Anomalia, 'estado' | 'revisadaPor' | 'revisadaEn' | 'nota' | 'version'> & {
      id: string;
    })[],
  ): Promise<string[]>;
  abstract listarAnomalias(
    trx: Transaccion,
    filtro: FiltroAnomalias,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Anomalia[]; total: number }>;
  abstract buscarAnomalia(trx: Transaccion, id: string): Promise<Anomalia | null>;
  abstract revisarAnomalia(
    trx: Transaccion,
    id: string,
    version: number,
    revision: {
      estado: 'confirmada' | 'descartada';
      nota: string | null;
      usuarioId: string;
      ahora: Date;
    },
  ): Promise<boolean>;
  abstract contarPendientes(trx: Transaccion, modulos: string[]): Promise<number>;
}
