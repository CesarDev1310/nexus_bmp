import type { Transaccion } from '../../../shared/base-de-datos';
import type { Documento, EntidadTipo, VersionDocumento } from '../domain/documento';

export interface Visibilidad {
  usuarioId: string;
  todaLaEmpresa: boolean;
  areas: string[];
  sensibles: boolean;
  /** Registros asociados que la persona no puede ver. */
  ocultos?: string[];
}

export interface Criterios {
  buscar?: string;
  categoria?: string;
  etiqueta?: string;
  entidadTipo?: EntidadTipo;
  entidadId?: string;
}

export type CambiosDocumento = Partial<
  Pick<Documento, 'nombre' | 'categoria' | 'etiquetas' | 'sensible' | 'estado'>
>;

export abstract class RepositorioDocumentos {
  abstract insertar(trx: Transaccion, empresaId: string, documento: Documento): Promise<void>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Documento | null>;
  abstract actualizar(
    trx: Transaccion,
    documento: Documento,
    cambios: CambiosDocumento,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract listar(
    trx: Transaccion,
    visibilidad: Visibilidad,
    criterios: Criterios,
    limite: number,
    desde: number,
  ): Promise<{ documentos: Documento[]; total: number }>;
  /** Los registros de esos tipos con documentos al alcance de la persona. */
  abstract registrosAsociados(
    trx: Transaccion,
    visibilidad: Visibilidad,
    tipos: readonly EntidadTipo[],
  ): Promise<{ tipo: EntidadTipo; id: string }[]>;
  abstract contarDeEntidad(trx: Transaccion, tipo: EntidadTipo, id: string): Promise<number>;
  abstract insertarVersion(
    trx: Transaccion,
    empresaId: string,
    version: VersionDocumento,
  ): Promise<void>;
  /** De la más reciente a la primera. */
  abstract versiones(trx: Transaccion, documentoIds: string[]): Promise<VersionDocumento[]>;
  abstract version(trx: Transaccion, id: string): Promise<VersionDocumento | null>;
  abstract guardarEnlace(
    trx: Transaccion,
    empresaId: string,
    hash: Buffer,
    enlace: { versionId: string; usuarioId: string; expiraEn: Date },
  ): Promise<void>;
  abstract enlace(
    trx: Transaccion,
    hash: Buffer,
  ): Promise<{ versionId: string; usuarioId: string; expiraEn: Date } | null>;
  /** Empresas con versiones por analizar; se consulta como plataforma. */
  abstract empresasConPendientes(trx: Transaccion, ahora: Date): Promise<string[]>;
  abstract reclamarPendientes(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<VersionDocumento[]>;
  abstract analizado(
    trx: Transaccion,
    id: string,
    cambios: { analisis?: 'Limpio' | 'Infectado'; intentos?: number; proximoAnalisis?: Date },
  ): Promise<void>;
}
