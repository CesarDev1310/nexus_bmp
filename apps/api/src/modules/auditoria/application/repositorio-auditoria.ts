import type { Transaccion } from '../../../shared/base-de-datos';
import type { EventoAuditoria } from '../domain/evento';

export interface EventoFechado extends EventoAuditoria {
  fecha: Date;
  correlacionId: string;
  ip: string | null;
}

export abstract class RepositorioAuditoria {
  abstract insertar(trx: Transaccion, empresaId: string, evento: EventoFechado): Promise<void>;
  abstract insertarPlataforma(trx: Transaccion, evento: EventoFechado): Promise<void>;
}
