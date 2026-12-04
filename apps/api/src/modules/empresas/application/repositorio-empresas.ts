import type { Transaccion } from '../../../shared/base-de-datos';
import type { ResumenEmpresa } from '../domain/empresa';

export abstract class RepositorioEmpresas {
  /** Empresa de la transacción actual; RLS impide ver cualquier otra. */
  abstract buscar(trx: Transaccion, empresaId: string): Promise<ResumenEmpresa | null>;
}
