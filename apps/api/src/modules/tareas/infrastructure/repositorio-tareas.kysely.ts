import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type Comentario,
  type ConsultaTareas,
  RepositorioTareas,
  type Tarea,
  type TareaPorAvisar,
  type VisibilidadTareas,
} from '../application/repositorio-tareas';
import { TAREAS_ABIERTAS } from '../domain/tarea';

const COLUMNAS = sql`id, titulo, descripcion, prioridad,
  to_char(fecha_limite, 'YYYY-MM-DD') as "fechaLimite", responsable_id as "responsableId",
  area_id as "areaId", estado, entidad_tipo as "entidadTipo", entidad_id as "entidadId",
  completada_en as "completadaEn", creado_por as "creadoPor",
  fecha_creacion as "fechaCreacion", version`;

const abierta = () => sql`estado = any(${[...TAREAS_ABIERTAS]}::text[])`;

function condiciones(v: VisibilidadTareas, c: ConsultaTareas): RawBuilder<unknown> {
  const todas: RawBuilder<unknown>[] = [
    v.todaLaEmpresa
      ? sql`true`
      : sql`(responsable_id = ${v.usuarioId} or creado_por = ${v.usuarioId}
          or area_id = any(${v.areas}::uuid[]) or responsable_id = any(${v.personas}::uuid[])
          or (responsable_id is null and area_id = ${v.areaPropia}::uuid))`,
  ];
  if (c.buscar) {
    const patron = patronBusqueda(c.buscar);
    todas.push(sql`(titulo ilike ${patron} or descripcion ilike ${patron})`);
  }
  if (c.vista === 'pendientes') todas.push(abierta());
  if (c.vista === 'vencidas') todas.push(abierta(), sql`fecha_limite < ${c.hoy}::date`);
  if (c.vista === 'completadas') todas.push(sql`estado = 'Completada'`);
  if (c.estado) todas.push(sql`estado = ${c.estado}`);
  if (c.prioridad) todas.push(sql`prioridad = ${c.prioridad}`);
  if (c.responsableId) todas.push(sql`responsable_id = ${c.responsableId}`);
  if (c.areaId) {
    todas.push(sql`(area_id = ${c.areaId}
      or (area_id is null and responsable_id = any(${c.personasDelArea}::uuid[])))`);
  }
  if (c.desde) todas.push(sql`fecha_limite >= ${c.desde}::date`);
  if (c.hasta) todas.push(sql`fecha_limite <= ${c.hasta}::date`);
  return sql.join(todas, sql` and `);
}

@Injectable()
export class RepositorioTareasKysely extends RepositorioTareas {
  async insertar(trx: Transaccion, empresaId: string, t: Tarea): Promise<void> {
    await sql`
      insert into tarea (id, empresa_id, titulo, descripcion, prioridad, fecha_limite,
        responsable_id, area_id, estado, entidad_tipo, entidad_id, completada_en, creado_por,
        fecha_creacion, version)
      values (${t.id}, ${empresaId}, ${t.titulo}, ${t.descripcion}, ${t.prioridad},
        ${t.fechaLimite}, ${t.responsableId}, ${t.areaId}, ${t.estado}, ${t.entidadTipo},
        ${t.entidadId}, ${t.completadaEn}, ${t.creadoPor}, ${t.fechaCreacion},
        ${t.version})`.execute(trx);
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Tarea | null> {
    const { rows } = await sql<Tarea>`
      select ${COLUMNAS} from tarea where id = ${id}
      ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async actualizar(trx: Transaccion, t: Tarea, actorId: string, ahora: Date): Promise<void> {
    await sql`
      update tarea set titulo = ${t.titulo}, descripcion = ${t.descripcion},
        prioridad = ${t.prioridad}, fecha_limite = ${t.fechaLimite},
        responsable_id = ${t.responsableId}, area_id = ${t.areaId}, estado = ${t.estado},
        completada_en = ${t.completadaEn}, modificado_por = ${actorId},
        fecha_modificacion = ${ahora}, version = version + 1
      where id = ${t.id}`.execute(trx);
  }

  async listar(
    trx: Transaccion,
    visibilidad: VisibilidadTareas,
    consulta: ConsultaTareas,
    limite: number,
    desde: number,
  ): Promise<Tarea[]> {
    const { rows } = await sql<Tarea>`
      select ${COLUMNAS} from tarea where ${condiciones(visibilidad, consulta)}
      order by fecha_limite, fecha_creacion, id limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contar(
    trx: Transaccion,
    visibilidad: VisibilidadTareas,
    consulta: ConsultaTareas,
  ): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from tarea
      where ${condiciones(visibilidad, consulta)}`.execute(trx);
    return rows[0].total;
  }

  async comentarios(trx: Transaccion, tareaId: string): Promise<Comentario[]> {
    const { rows } = await sql<Comentario>`
      select id, autor_id as "autorId", texto, fecha from tarea_comentario
      where tarea_id = ${tareaId} order by fecha, id`.execute(trx);
    return rows;
  }

  async comentar(
    trx: Transaccion,
    empresaId: string,
    tareaId: string,
    c: Comentario,
  ): Promise<void> {
    await sql`
      insert into tarea_comentario (id, empresa_id, tarea_id, autor_id, texto, fecha)
      values (${c.id}, ${empresaId}, ${tareaId}, ${c.autorId}, ${c.texto},
        ${c.fecha})`.execute(trx);
  }

  async contarAbiertas(trx: Transaccion, areaId?: string): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from tarea
      where ${abierta()} ${areaId ? sql`and area_id = ${areaId}` : sql``}`.execute(trx);
    return rows[0].total;
  }

  async abiertasDe(trx: Transaccion, responsableId: string): Promise<string[]> {
    const { rows } = await sql<{ titulo: string }>`
      select titulo from tarea where ${abierta()} and responsable_id = ${responsableId}
      order by fecha_limite, id`.execute(trx);
    return rows.map((f) => f.titulo);
  }

  async porAvisar(trx: Transaccion, hoy: string): Promise<TareaPorAvisar[]> {
    const { rows } = await sql<TareaPorAvisar>`
      select id, titulo, fecha_limite::text as "fechaLimite", responsable_id as "responsableId",
        avisada_por_vencer as "avisadaPorVencer", avisada_vencida as "avisadaVencida"
      from tarea
      where ${abierta()} and responsable_id is not null and fecha_limite <= ${hoy}::date
      order by fecha_limite, id`.execute(trx);
    return rows;
  }

  async abiertasConPlazo(
    trx: Transaccion,
  ): Promise<{ id: string; titulo: string; fechaLimite: string }[]> {
    const { rows } = await sql<{ id: string; titulo: string; fechaLimite: string }>`
      select id, titulo, fecha_limite::text as "fechaLimite"
      from tarea where ${abierta()}
      order by fecha_limite, id`.execute(trx);
    return rows;
  }

  async marcarAvisada(
    trx: Transaccion,
    id: string,
    aviso: 'por_vencer' | 'vencida',
    clave: string,
  ): Promise<void> {
    const columna = sql.ref(aviso === 'vencida' ? 'avisada_vencida' : 'avisada_por_vencer');
    await sql`update tarea set ${columna} = ${clave} where id = ${id}`.execute(trx);
  }

  async escritoPor(trx: Transaccion, usuarioId: string) {
    const { rows } = await sql<{ tarea: string; tipo: string; texto: string; fecha: Date }>`
      select titulo as tarea, 'Tarea creada' as tipo, descripcion as texto,
        fecha_creacion as fecha
      from tarea where creado_por = ${usuarioId}
      union all
      select t.titulo, 'Comentario', c.texto, c.fecha
      from tarea_comentario c join tarea t on t.id = c.tarea_id
      where c.autor_id = ${usuarioId}
      order by fecha`.execute(trx);
    return rows;
  }
}
