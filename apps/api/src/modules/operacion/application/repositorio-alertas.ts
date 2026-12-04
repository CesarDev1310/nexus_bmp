import type { Transaccion } from '../../../shared/base-de-datos';

export abstract class RepositorioAlertas {
  abstract insertar(trx: Transaccion, tipo: string, detalle: string, fecha: Date): Promise<void>;
}
