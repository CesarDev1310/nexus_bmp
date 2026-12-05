import type { Transaccion } from '../../../shared/base-de-datos';
import type { Guardado } from './repositorio-organizacion';

export interface DatosCentro {
  codigo: string;
  nombre: string;
  areaId: string;
  activo: boolean;
}

export interface CentroCosto extends DatosCentro {
  id: string;
  version: number;
}

export abstract class RepositorioCentros {
  abstract listar(trx: Transaccion): Promise<CentroCosto[]>;
  abstract buscar(trx: Transaccion, id: string): Promise<CentroCosto | null>;
  /** Devuelve false si el código ya existe. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosCentro,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosCentro,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado>;
  abstract eliminar(trx: Transaccion, id: string): Promise<void>;
}
