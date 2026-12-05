import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type RawBuilder, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import {
  type EventoFechado,
  type FiltroBitacora,
  type Registrado,
  RepositorioAuditoria,
} from '../application/repositorio-auditoria';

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
  const detalle = evento.cambios?.length
    ? { ...evento.detalle, cambios: evento.cambios }
    : evento.detalle;
  return { id, ip: evento.ip, detalle: detalle ? JSON.stringify(detalle) : null };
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

function condiciones(f: FiltroBitacora): RawBuilder<unknown> {
  const partes: RawBuilder<unknown>[] = [sql`true`];
  const dia = sql`(e.fecha at time zone ${f.zonaHoraria})::date`;
  if (f.desde) partes.push(sql`${dia} >= ${f.desde}::date`);
  if (f.hasta) partes.push(sql`${dia} <= ${f.hasta}::date`);
  if (f.usuarioId) partes.push(sql`e.usuario_id = ${f.usuarioId}`);
  if (f.entidad) partes.push(sql`e.entidad = ${f.entidad}`);
  if (f.accion) partes.push(sql`e.accion = ${f.accion}`);
  if (f.resultado) partes.push(sql`e.resultado = ${f.resultado}`);
  return sql.join(partes, sql` and `);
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

  async consultar(
    trx: Transaccion,
    filtro: FiltroBitacora,
    limite: number,
    desplazamiento: number,
  ): Promise<Registrado[]> {
    const { rows } = await sql<Registrado>`
      select e.id, e.fecha, e.usuario_id as "usuarioId", e.accion, e.entidad,
             e.entidad_id as "entidadId", e.resultado, c.ip, c.detalle
      from auditoria_evento e
      left join auditoria_contexto c on c.id = e.contexto_id
      where ${condiciones(filtro)}
      order by e.fecha desc, e.id
      limit ${limite} offset ${desplazamiento}`.execute(trx);
    return rows;
  }

  async contar(trx: Transaccion, filtro: FiltroBitacora): Promise<number> {
    const { rows } = await sql<{ total: string }>`
      select count(*) as total from auditoria_evento e where ${condiciones(filtro)}`.execute(trx);
    return Number(rows[0].total);
  }

  async valoresRegistrados(trx: Transaccion): Promise<{ acciones: string[]; entidades: string[] }> {
    const { rows } = await sql<{ acciones: string[] | null; entidades: string[] | null }>`
      select array_agg(distinct accion) as acciones, array_agg(distinct entidad) as entidades
      from auditoria_evento`.execute(trx);
    return {
      acciones: (rows[0].acciones ?? []).sort(),
      entidades: (rows[0].entidades ?? []).sort(),
    };
  }

  /** D-21: la IP de sus acciones y los valores sobre su persona. Los eventos no cambian. */
  async anonimizar(trx: Transaccion, usuarioId: string): Promise<void> {
    await sql`update auditoria_contexto set ip = null where id in (
      select contexto_id from auditoria_evento where usuario_id = ${usuarioId})`.execute(trx);
    await sql`update auditoria_contexto set detalle = null where id in (
      select contexto_id from auditoria_evento
      where entidad = 'usuario' and entidad_id = ${usuarioId})`.execute(trx);
  }
}
