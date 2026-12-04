import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type EventoFechado, RepositorioAuditoria } from '../application/repositorio-auditoria';

interface FilaEvento {
  id: string;
  usuario_id: string | null;
  fecha: Date;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  resultado: string;
  correlacion_id: string;
  contexto_id: string;
}

interface Contexto {
  id: string;
  ip: string | null;
  detalle: string | null;
}

interface TablasAuditoria {
  auditoria_contexto: Contexto & { empresa_id: string };
  auditoria_evento: FilaEvento & { empresa_id: string };
  auditoria_contexto_plataforma: Contexto;
  auditoria_plataforma: FilaEvento;
}

function contexto(id: string, evento: EventoFechado): Contexto {
  return { id, ip: evento.ip, detalle: evento.detalle ? JSON.stringify(evento.detalle) : null };
}

function fila(evento: EventoFechado, contextoId: string): FilaEvento {
  return {
    id: randomUUID(),
    usuario_id: evento.usuarioId,
    fecha: evento.fecha,
    accion: evento.accion,
    entidad: evento.entidad,
    entidad_id: evento.entidadId,
    resultado: evento.resultado,
    correlacion_id: evento.correlacionId,
    contexto_id: contextoId,
  };
}

@Injectable()
export class RepositorioAuditoriaKysely extends RepositorioAuditoria {
  async insertar(trx: Transaccion, empresaId: string, evento: EventoFechado): Promise<void> {
    const db = tablas<TablasAuditoria>(trx);
    const contextoId = randomUUID();
    await db
      .insertInto('auditoria_contexto')
      .values({ ...contexto(contextoId, evento), empresa_id: empresaId })
      .execute();
    await db
      .insertInto('auditoria_evento')
      .values({ ...fila(evento, contextoId), empresa_id: empresaId })
      .execute();
  }

  async insertarPlataforma(trx: Transaccion, evento: EventoFechado): Promise<void> {
    const db = tablas<TablasAuditoria>(trx);
    const contextoId = randomUUID();
    await db
      .insertInto('auditoria_contexto_plataforma')
      .values(contexto(contextoId, evento))
      .execute();
    await db.insertInto('auditoria_plataforma').values(fila(evento, contextoId)).execute();
  }
}
