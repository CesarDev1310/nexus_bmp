import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type EventoPresupuesto,
  type FiltroPresupuestos,
  type Presupuesto,
  RepositorioPresupuestos,
} from '../application/repositorios';
import { type EstadoPresupuesto, UMBRALES_POR_DEFECTO } from '../domain/presupuesto';

const PRESUPUESTO = sql`id, periodo, area_id as "areaId", categoria_id as "categoriaId", monto,
  estado, alertados, creado_por as "creadoPor", aprobado_por as "aprobadoPor",
  aprobado_en as "aprobadoEn", version`;

type Clave = Pick<Presupuesto, 'periodo' | 'areaId' | 'categoriaId'>;

const COLUMNAS = {
  monto: 'monto',
  estado: 'estado',
  aprobadoPor: 'aprobado_por',
  aprobadoEn: 'aprobado_en',
} as const;

@Injectable()
export class RepositorioPresupuestosKysely extends RepositorioPresupuestos {
  async listar(
    trx: Transaccion,
    filtro: FiltroPresupuestos,
    areas: string[] | null,
  ): Promise<Presupuesto[]> {
    const condiciones: RawBuilder<unknown>[] = [sql`true`];
    if (areas) condiciones.push(sql`area_id = any(${areas}::uuid[])`);
    if (filtro.periodo) condiciones.push(sql`periodo like ${`${filtro.periodo}%`}`);
    if (filtro.areaId) condiciones.push(sql`area_id = ${filtro.areaId}`);
    if (filtro.categoriaId) condiciones.push(sql`categoria_id = ${filtro.categoriaId}`);
    if (filtro.estado) condiciones.push(sql`estado = ${filtro.estado}`);
    const { rows } = await sql<Presupuesto>`
      select ${PRESUPUESTO} from presupuesto where ${sql.join(condiciones, sql` and `)}
      order by periodo desc, area_id, categoria_id, fecha_creacion desc
      limit 1000`.execute(trx);
    return rows;
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Presupuesto | null> {
    const { rows } = await sql<Presupuesto>`
      select ${PRESUPUESTO} from presupuesto where id = ${id}
      ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async deClave(
    trx: Transaccion,
    c: Clave,
    estado: EstadoPresupuesto,
  ): Promise<Presupuesto | null> {
    const { rows } = await sql<Presupuesto>`
      select ${PRESUPUESTO} from presupuesto
      where periodo = ${c.periodo} and area_id = ${c.areaId}
        and categoria_id = ${c.categoriaId} and estado = ${estado}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    p: Presupuesto,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into presupuesto (id, empresa_id, periodo, area_id, categoria_id, monto, estado,
        creado_por, fecha_creacion, version)
      values (${p.id}, ${empresaId}, ${p.periodo}, ${p.areaId}, ${p.categoriaId}, ${p.monto},
        ${p.estado}, ${p.creadoPor}, ${ahora}, ${p.version})
      on conflict do nothing
      returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    cambios: Partial<Pick<Presupuesto, keyof typeof COLUMNAS>>,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    const asignaciones = Object.entries(cambios).map(
      ([campo, valor]) => sql`${sql.ref(COLUMNAS[campo as keyof typeof COLUMNAS])} = ${valor}`,
    );
    await sql`
      update presupuesto set ${sql.join(asignaciones)}, modificado_por = ${actorId},
        fecha_modificacion = ${ahora}, version = version + 1
      where id = ${id}`.execute(trx);
  }

  async marcarAlertados(trx: Transaccion, id: string, umbrales: number[]): Promise<void> {
    await sql`
      update presupuesto set alertados = ${umbrales}::int[] where id = ${id}`.execute(trx);
  }

  async anotar(
    trx: Transaccion,
    empresaId: string,
    presupuestoId: string,
    e: EventoPresupuesto,
  ): Promise<void> {
    await sql`
      insert into presupuesto_evento (empresa_id, presupuesto_id, accion, monto, usuario_id,
        fecha)
      values (${empresaId}, ${presupuestoId}, ${e.accion}, ${e.monto}, ${e.usuarioId},
        ${e.fecha})`.execute(trx);
  }

  async historial(trx: Transaccion, presupuestoId: string): Promise<EventoPresupuesto[]> {
    const { rows } = await sql<EventoPresupuesto>`
      select accion, monto, usuario_id as "usuarioId", fecha from presupuesto_evento
      where presupuesto_id = ${presupuestoId} order by id`.execute(trx);
    return rows;
  }

  async ejecutado(trx: Transaccion, c: Clave): Promise<string> {
    const { rows } = await sql<{ total: string }>`
      select coalesce(sum(importe_base), 0)::numeric(18,2)::text as total from gasto
      where estado = 'Aprobado' and area_id = ${c.areaId} and categoria_id = ${c.categoriaId}
        and to_char(fecha, 'YYYY-MM') like ${`${c.periodo}%`}`.execute(trx);
    return rows[0].total;
  }

  async umbrales(trx: Transaccion): Promise<number[]> {
    const { rows } = await sql<{ porcentaje: number }>`
      select porcentaje from umbral_presupuesto order by porcentaje`.execute(trx);
    return rows.length > 0 ? rows.map((f) => f.porcentaje) : [...UMBRALES_POR_DEFECTO];
  }

  async guardarUmbrales(trx: Transaccion, empresaId: string, umbrales: number[]): Promise<void> {
    await sql`delete from umbral_presupuesto`.execute(trx);
    for (const porcentaje of umbrales) {
      await sql`
        insert into umbral_presupuesto (empresa_id, porcentaje)
        values (${empresaId}, ${porcentaje})`.execute(trx);
    }
  }
}
