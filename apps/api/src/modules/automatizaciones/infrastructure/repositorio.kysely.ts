import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type Ejecucion,
  type EjecucionNueva,
  type FiltroEjecuciones,
  type Regla,
  RepositorioAutomatizaciones,
  type Resultado,
} from '../application/repositorio';
import type { EntidadRegla, EventoRegla } from '../domain/regla';

const REGLA = sql`id, nombre, entidad, evento, condiciones, accion, activa,
  autor_id as "autorId", version`;

const EJECUCION = sql`e.id, e.regla_id as "reglaId", r.nombre as regla, e.evento_id as "eventoId",
  e.entidad, e.entidad_id as "entidadId", e.datos, e.nivel, e.estado, e.intentos, e.error,
  e.creada, e.terminada`;

const EJECUCIONES = sql`ejecucion_automatizacion e
  join regla_automatizacion r on r.id = e.regla_id`;

@Injectable()
export class RepositorioAutomatizacionesKysely extends RepositorioAutomatizaciones {
  async reglas(trx: Transaccion): Promise<Regla[]> {
    const { rows } = await sql<Regla>`
      select ${REGLA} from regla_automatizacion order by lower(nombre)`.execute(trx);
    return rows;
  }

  async regla(trx: Transaccion, id: string, bloquear = false): Promise<Regla | null> {
    const { rows } = await sql<Regla>`
      select ${REGLA} from regla_automatizacion where id = ${id}
      ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async activas(trx: Transaccion, entidad: EntidadRegla, evento: EventoRegla): Promise<Regla[]> {
    const { rows } = await sql<Regla>`
      select ${REGLA} from regla_automatizacion
      where activa and entidad = ${entidad} and evento = ${evento}
      order by fecha_creacion, id`.execute(trx);
    return rows;
  }

  async insertarRegla(
    trx: Transaccion,
    empresaId: string,
    r: Regla,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into regla_automatizacion (id, empresa_id, nombre, entidad, evento, condiciones,
        accion, activa, autor_id, creado_por, fecha_creacion, version)
      values (${r.id}, ${empresaId}, ${r.nombre}, ${r.entidad}, ${r.evento},
        ${JSON.stringify(r.condiciones)}::jsonb, ${JSON.stringify(r.accion)}::jsonb,
        ${r.activa}, ${r.autorId}, ${r.autorId}, ${ahora}, ${r.version})
      on conflict do nothing
      returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizarRegla(trx: Transaccion, r: Regla, actorId: string, ahora: Date): Promise<void> {
    await sql`
      update regla_automatizacion set nombre = ${r.nombre}, entidad = ${r.entidad},
        evento = ${r.evento}, condiciones = ${JSON.stringify(r.condiciones)}::jsonb,
        accion = ${JSON.stringify(r.accion)}::jsonb, activa = ${r.activa},
        autor_id = ${r.autorId}, modificado_por = ${actorId}, fecha_modificacion = ${ahora},
        version = version + 1
      where id = ${r.id}`.execute(trx);
  }

  async nombreEnUso(trx: Transaccion, nombre: string, exceptoId: string): Promise<boolean> {
    const { rows } = await sql`
      select 1 from regla_automatizacion
      where lower(nombre) = lower(${nombre}) and id <> ${exceptoId}`.execute(trx);
    return rows.length > 0;
  }

  async encolar(trx: Transaccion, empresaId: string, n: EjecucionNueva): Promise<void> {
    await sql`
      insert into ejecucion_automatizacion (empresa_id, regla_id, evento_id, entidad, entidad_id,
        datos, nivel, estado, error, proximo_intento, creada, terminada)
      values (${empresaId}, ${n.reglaId}, ${n.eventoId}, ${n.entidad}, ${n.entidadId},
        ${JSON.stringify(n.datos)}::jsonb, ${n.nivel}, ${n.estado}, ${n.error}, ${n.creada},
        ${n.creada}, ${n.estado === 'Pendiente' ? null : n.creada})
      on conflict (empresa_id, regla_id, evento_id) do nothing`.execute(trx);
  }

  async reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Ejecucion[]> {
    const reclamadas = await sql<{ id: string }>`
      update ejecucion_automatizacion set proximo_intento = ${reservaHasta}
      where id in (
        select id from ejecucion_automatizacion
        where estado = 'Pendiente' and proximo_intento <= ${ahora}
        order by creada, id
        limit ${limite}
        for update skip locked
      )
      returning id`.execute(trx);
    const ids = reclamadas.rows.map((f) => f.id);
    if (ids.length === 0) return [];
    const { rows } = await sql<Ejecucion>`
      select ${EJECUCION} from ${EJECUCIONES}
      where e.id = any(${ids}::uuid[]) order by e.creada, e.id`.execute(trx);
    return rows;
  }

  async resolver(trx: Transaccion, id: string, r: Resultado): Promise<void> {
    await sql`
      update ejecucion_automatizacion set estado = ${r.estado}, intentos = ${r.intentos},
        error = ${r.error}, proximo_intento = ${r.proximo}, terminada = ${r.terminada}
      where id = ${id}`.execute(trx);
  }

  async ejecucion(trx: Transaccion, id: string, bloquear = false): Promise<Ejecucion | null> {
    const { rows } = await sql<Ejecucion>`
      select ${EJECUCION} from ${EJECUCIONES} where e.id = ${id}
      ${bloquear ? sql`for no key update of e` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async ejecuciones(
    trx: Transaccion,
    filtro: FiltroEjecuciones,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Ejecucion[]; total: number }> {
    const condiciones: RawBuilder<unknown>[] = [sql`true`];
    if (filtro.reglaId) condiciones.push(sql`e.regla_id = ${filtro.reglaId}`);
    if (filtro.estado) condiciones.push(sql`e.estado = ${filtro.estado}`);
    const donde = sql`from ${EJECUCIONES} where ${sql.join(condiciones, sql` and `)}`;
    const cuenta = await sql<{ total: number }>`select count(*)::int as total ${donde}`.execute(
      trx,
    );
    const { rows } = await sql<Ejecucion>`
      select ${EJECUCION} ${donde}
      order by e.creada desc, e.id limit ${limite} offset ${desde}`.execute(trx);
    return { elementos: rows, total: cuenta.rows[0].total };
  }
}
