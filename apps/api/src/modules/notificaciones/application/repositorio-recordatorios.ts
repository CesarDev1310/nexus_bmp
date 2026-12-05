import type { Transaccion } from '../../../shared/base-de-datos';
import type { Enviados, EventoRecordable, ReglaRecordatorio } from '../domain/recordatorios';

export abstract class RepositorioRecordatorios {
  abstract reglas(trx: Transaccion): Promise<ReglaRecordatorio[]>;
  abstract guardarReglas(
    trx: Transaccion,
    empresaId: string,
    reglas: ReglaRecordatorio[],
  ): Promise<void>;
  abstract enviados(
    trx: Transaccion,
    evento: EventoRecordable,
    claves: string[],
  ): Promise<Map<string, Enviados>>;
  /** False si otra instancia ya anotó ese número de recordatorio. */
  abstract anotar(
    trx: Transaccion,
    empresaId: string,
    evento: EventoRecordable,
    clave: string,
    hechos: Enviados,
  ): Promise<boolean>;
}
