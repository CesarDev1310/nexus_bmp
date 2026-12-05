import type { Transaccion } from '../../../shared/base-de-datos';
import type { Detalle, EventoAuditoria, Resultado } from '../domain/evento';

export interface EventoFechado extends EventoAuditoria {
  fecha: Date;
  correlacionId: string;
  ip: string | null;
}

export interface FiltroBitacora {
  /** Los días del filtro son los de la empresa (D-16). */
  zonaHoraria: string;
  desde?: string;
  hasta?: string;
  usuarioId?: string;
  entidad?: string;
  accion?: string;
  resultado?: Resultado;
}

export interface Registrado {
  id: string;
  fecha: Date;
  usuarioId: string | null;
  accion: string;
  entidad: string;
  entidadId: string | null;
  resultado: Resultado;
  ip: string | null;
  detalle: Detalle | null;
}

export abstract class RepositorioAuditoria {
  abstract insertar(trx: Transaccion, empresaId: string, evento: EventoFechado): Promise<void>;
  abstract insertarPlataforma(trx: Transaccion, evento: EventoFechado): Promise<void>;
  /** Del más reciente al más antiguo, solo de la empresa en contexto. */
  abstract consultar(
    trx: Transaccion,
    filtro: FiltroBitacora,
    limite: number,
    desplazamiento: number,
  ): Promise<Registrado[]>;
  abstract contar(trx: Transaccion, filtro: FiltroBitacora): Promise<number>;
  abstract valoresRegistrados(
    trx: Transaccion,
  ): Promise<{ acciones: string[]; entidades: string[] }>;
  abstract anonimizar(trx: Transaccion, usuarioId: string): Promise<void>;
}
