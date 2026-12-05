import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type Activo,
  type EventoActivo,
  type FiltroActivos,
  type Mantenimiento,
  RepositorioActivos,
  type ResponsablesVisibles,
} from '../application/repositorio-activos';

const COLUMNAS = sql`id, codigo, descripcion, serie, ubicacion,
  responsable_id as "responsableId", estado, version`;

function condiciones(visibles: ResponsablesVisibles, f: FiltroActivos): RawBuilder<unknown> {
  const todas = [sql`true`];
  if (visibles) todas.push(sql`responsable_id = any(${visibles}::uuid[])`);
  if (f.buscar) {
    const patron = patronBusqueda(f.buscar);
    todas.push(
      sql`(codigo ilike ${patron} or descripcion ilike ${patron} or serie ilike ${patron})`,
    );
  }
  if (f.estado) todas.push(sql`estado = ${f.estado}`);
  if (f.responsableId) todas.push(sql`responsable_id = ${f.responsableId}`);
  if (f.delArea) todas.push(sql`responsable_id = any(${f.delArea}::uuid[])`);
  const dia = sql`(fecha_creacion at time zone ${f.zonaHoraria ?? 'UTC'})::date`;
  if (f.desde) todas.push(sql`${dia} >= ${f.desde}::date`);
  if (f.hasta) todas.push(sql`${dia} <= ${f.hasta}::date`);
  return sql.join(todas, sql` and `);
}

@Injectable()
export class RepositorioActivosKysely extends RepositorioActivos {
  async listar(
    trx: Transaccion,
    visibles: ResponsablesVisibles,
    filtro: FiltroActivos,
    limite: number,
    desde: number,
  ): Promise<Activo[]> {
    const { rows } = await sql<Activo>`
      select ${COLUMNAS} from activo where ${condiciones(visibles, filtro)}
      order by fecha_creacion desc, id limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contar(
    trx: Transaccion,
    visibles: ResponsablesVisibles,
    filtro: FiltroActivos,
  ): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from activo
      where ${condiciones(visibles, filtro)}`.execute(trx);
    return rows[0].total;
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Activo | null> {
    const { rows } = await sql<Activo>`
      select ${COLUMNAS} from activo where id = ${id}
      ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    a: Activo,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into activo (id, empresa_id, codigo, descripcion, serie, ubicacion, responsable_id,
        estado, creado_por, fecha_creacion)
      values (${a.id}, ${empresaId}, ${a.codigo}, ${a.descripcion}, ${a.serie}, ${a.ubicacion},
        ${a.responsableId}, ${a.estado}, ${actorId}, ${ahora})
      on conflict do nothing returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizar(
    trx: Transaccion,
    a: Activo,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado'> {
    try {
      await sql`
        update activo set codigo = ${a.codigo}, descripcion = ${a.descripcion},
          serie = ${a.serie}, ubicacion = ${a.ubicacion}, responsable_id = ${a.responsableId},
          estado = ${a.estado}, modificado_por = ${actorId}, fecha_modificacion = ${ahora},
          version = version + 1
        where id = ${a.id}`.execute(trx);
      return 'ok';
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return 'duplicado';
      throw error;
    }
  }

  async anotar(
    trx: Transaccion,
    empresaId: string,
    activoId: string,
    e: EventoActivo,
  ): Promise<void> {
    await sql`
      insert into activo_evento (empresa_id, activo_id, accion, estado, responsable_id,
        comentario, usuario_id, fecha)
      values (${empresaId}, ${activoId}, ${e.accion}, ${e.estado}, ${e.responsableId},
        ${e.comentario}, ${e.usuarioId}, ${e.fecha})`.execute(trx);
  }

  async eventos(trx: Transaccion, activoId: string): Promise<EventoActivo[]> {
    const { rows } = await sql<EventoActivo>`
      select accion, estado, responsable_id as "responsableId", comentario,
        usuario_id as "usuarioId", fecha
      from activo_evento where activo_id = ${activoId} order by orden desc`.execute(trx);
    return rows;
  }

  async registrarMantenimiento(
    trx: Transaccion,
    empresaId: string,
    activoId: string,
    m: Mantenimiento,
  ): Promise<void> {
    await sql`
      insert into mantenimiento (id, empresa_id, activo_id, tipo, fecha, detalle, costo,
        registrado_por, fecha_registro)
      values (${m.id}, ${empresaId}, ${activoId}, ${m.tipo}, ${m.fecha}, ${m.detalle},
        ${m.costo}, ${m.registradoPor}, ${m.fechaRegistro})`.execute(trx);
  }

  async mantenimientos(trx: Transaccion, activoId: string): Promise<Mantenimiento[]> {
    const { rows } = await sql<Mantenimiento>`
      select id, tipo, to_char(fecha, 'YYYY-MM-DD') as fecha, detalle, costo::text as costo,
        registrado_por as "registradoPor", fecha_registro as "fechaRegistro"
      from mantenimiento m where activo_id = ${activoId}
      order by m.fecha desc, fecha_registro desc`.execute(trx);
    return rows;
  }

  async responsables(trx: Transaccion, visibles: ResponsablesVisibles): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select distinct responsable_id as id from activo
      where responsable_id is not null and ${condiciones(visibles, {})}`.execute(trx);
    return rows.map((f) => f.id);
  }

  async asignadosA(trx: Transaccion, usuarioId: string): Promise<Activo[]> {
    const { rows } = await sql<Activo>`
      select ${COLUMNAS} from activo where responsable_id = ${usuarioId}
      order by codigo`.execute(trx);
    return rows;
  }
}
