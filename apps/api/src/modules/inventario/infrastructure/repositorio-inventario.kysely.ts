import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type Almacen,
  type Asiento,
  type Existencia,
  type FiltroExistencias,
  type FiltroMovimientos,
  type FiltroProductos,
  type Movimiento,
  type Producto,
  RepositorioInventario,
  type Saldo,
} from '../application/repositorio-inventario';

const ALMACEN = sql`id, codigo, nombre, ubicaciones, activo, version`;
const PRODUCTO = sql`id, sku, nombre, categoria, unidad, decimales, activo, version`;
const SALDO = sql`trim_scale(cantidad)::text as cantidad, trim_scale(minimo)::text as minimo,
  alertado`;
const MOVIMIENTO = sql`m.id, m.operacion_id as "operacionId", m.producto_id as "productoId",
  m.almacen_id as "almacenId", m.otro_almacen_id as "otroAlmacenId", m.tipo,
  trim_scale(m.cantidad)::text as cantidad, trim_scale(m.saldo)::text as saldo, m.motivo,
  m.responsable_id as "responsableId", m.revierte_id as "revierteId", m.fecha`;

const BAJO = sql`(e.minimo is not null and e.cantidad <= e.minimo)`;

/** Un código repetido no es un error del servidor. */
const duplicado = (error: unknown): boolean => (error as { code?: string }).code === '23505';

const todas = (condiciones: RawBuilder<unknown>[]) => sql.join(condiciones, sql` and `);

function deProductos(f: FiltroProductos): RawBuilder<unknown> {
  const condiciones = [sql`true`];
  if (f.buscar) {
    const patron = patronBusqueda(f.buscar);
    condiciones.push(sql`(sku ilike ${patron} or nombre ilike ${patron})`);
  }
  if (f.categoria) condiciones.push(sql`lower(categoria) = lower(${f.categoria})`);
  if (f.activo !== undefined) condiciones.push(sql`activo = ${f.activo}`);
  return todas(condiciones);
}

function deExistencias(f: FiltroExistencias): RawBuilder<unknown> {
  const condiciones = [sql`true`];
  if (f.buscar) {
    const patron = patronBusqueda(f.buscar);
    condiciones.push(sql`(p.sku ilike ${patron} or p.nombre ilike ${patron})`);
  }
  if (f.productoId) condiciones.push(sql`e.producto_id = ${f.productoId}`);
  if (f.almacenId) condiciones.push(sql`e.almacen_id = ${f.almacenId}`);
  if (f.bajoMinimo) condiciones.push(BAJO, sql`p.activo`);
  return todas(condiciones);
}

function deMovimientos(f: FiltroMovimientos): RawBuilder<unknown> {
  const condiciones = [sql`true`];
  const dia = sql`(m.fecha at time zone ${f.zonaHoraria})::date`;
  if (f.productoId) condiciones.push(sql`m.producto_id = ${f.productoId}`);
  if (f.almacenId) condiciones.push(sql`m.almacen_id = ${f.almacenId}`);
  if (f.tipo) condiciones.push(sql`m.tipo = ${f.tipo}`);
  if (f.responsableId) condiciones.push(sql`m.responsable_id = ${f.responsableId}`);
  if (f.desde) condiciones.push(sql`${dia} >= ${f.desde}::date`);
  if (f.hasta) condiciones.push(sql`${dia} <= ${f.hasta}::date`);
  return todas(condiciones);
}

@Injectable()
export class RepositorioInventarioKysely extends RepositorioInventario {
  async almacenes(trx: Transaccion): Promise<Almacen[]> {
    const { rows } = await sql<Almacen>`
      select ${ALMACEN} from almacen order by lower(nombre), id`.execute(trx);
    return rows;
  }

  async almacen(trx: Transaccion, id: string, bloquear = false): Promise<Almacen | null> {
    const { rows } = await sql<Almacen>`
      select ${ALMACEN} from almacen where id = ${id}
      ${bloquear ? sql`for update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertarAlmacen(
    trx: Transaccion,
    empresaId: string,
    a: Almacen,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into almacen (id, empresa_id, codigo, nombre, ubicaciones, activo, creado_por,
        fecha_creacion)
      values (${a.id}, ${empresaId}, ${a.codigo}, ${a.nombre}, ${a.ubicaciones}::text[],
        ${a.activo}, ${actorId}, ${ahora})
      on conflict do nothing returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizarAlmacen(
    trx: Transaccion,
    a: Almacen,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado' | 'version'> {
    try {
      const { rows } = await sql`
        update almacen set codigo = ${a.codigo}, nombre = ${a.nombre},
          ubicaciones = ${a.ubicaciones}::text[], activo = ${a.activo},
          modificado_por = ${actorId}, fecha_modificacion = ${ahora}, version = version + 1
        where id = ${a.id} and version = ${a.version} returning id`.execute(trx);
      return rows.length > 0 ? 'ok' : 'version';
    } catch (error) {
      if (duplicado(error)) return 'duplicado';
      throw error;
    }
  }

  async productos(
    trx: Transaccion,
    filtro: FiltroProductos,
    limite: number,
    desde: number,
  ): Promise<Producto[]> {
    const { rows } = await sql<Producto>`
      select ${PRODUCTO} from producto where ${deProductos(filtro)}
      order by lower(nombre), id limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contarProductos(trx: Transaccion, filtro: FiltroProductos): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from producto where ${deProductos(filtro)}`.execute(trx);
    return rows[0].total;
  }

  async producto(trx: Transaccion, id: string, bloquear = false): Promise<Producto | null> {
    const { rows } = await sql<Producto>`
      select ${PRODUCTO} from producto where id = ${id}
      ${bloquear ? sql`for update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertarProducto(
    trx: Transaccion,
    empresaId: string,
    p: Producto,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into producto (id, empresa_id, sku, nombre, categoria, unidad, decimales, activo,
        creado_por, fecha_creacion)
      values (${p.id}, ${empresaId}, ${p.sku}, ${p.nombre}, ${p.categoria}, ${p.unidad},
        ${p.decimales}, ${p.activo}, ${actorId}, ${ahora})
      on conflict do nothing returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizarProducto(
    trx: Transaccion,
    p: Producto,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'duplicado' | 'version'> {
    try {
      const { rows } = await sql`
        update producto set sku = ${p.sku}, nombre = ${p.nombre}, categoria = ${p.categoria},
          unidad = ${p.unidad}, decimales = ${p.decimales}, activo = ${p.activo},
          modificado_por = ${actorId}, fecha_modificacion = ${ahora}, version = version + 1
        where id = ${p.id} and version = ${p.version} returning id`.execute(trx);
      return rows.length > 0 ? 'ok' : 'version';
    } catch (error) {
      if (duplicado(error)) return 'duplicado';
      throw error;
    }
  }

  async tieneMovimientos(trx: Transaccion, productoId: string): Promise<boolean> {
    const { rows } = await sql`
      select 1 from movimiento where producto_id = ${productoId} limit 1`.execute(trx);
    return rows.length > 0;
  }

  async tieneExistencias(
    trx: Transaccion,
    de: { productoId?: string; almacenId?: string },
  ): Promise<boolean> {
    const cual = de.productoId
      ? sql`producto_id = ${de.productoId}`
      : sql`almacen_id = ${de.almacenId}`;
    const { rows } = await sql`
      select 1 from existencia where cantidad > 0 and ${cual} limit 1`.execute(trx);
    return rows.length > 0;
  }

  async aplicar(
    trx: Transaccion,
    empresaId: string,
    productoId: string,
    almacenId: string,
    cantidad: string,
  ): Promise<Saldo | null> {
    await this.asegurar(trx, empresaId, productoId, almacenId);
    // La condición se vuelve a evaluar sobre la fila que dejó quien la tenía bloqueada.
    const { rows } = await sql<Saldo>`
      update existencia set cantidad = cantidad + ${cantidad}::numeric
      where producto_id = ${productoId} and almacen_id = ${almacenId}
        and cantidad + ${cantidad}::numeric >= 0
      returning ${SALDO}`.execute(trx);
    return rows[0] ?? null;
  }

  async fijarLimites(
    trx: Transaccion,
    empresaId: string,
    productoId: string,
    almacenId: string,
    limites: { minimo: string; maximo: string } | null,
  ): Promise<Saldo> {
    await this.asegurar(trx, empresaId, productoId, almacenId);
    const { rows } = await sql<Saldo>`
      update existencia set minimo = ${limites?.minimo ?? null}::numeric,
        maximo = ${limites?.maximo ?? null}::numeric
      where producto_id = ${productoId} and almacen_id = ${almacenId}
      returning ${SALDO}`.execute(trx);
    return rows[0];
  }

  async marcarAlerta(
    trx: Transaccion,
    productoId: string,
    almacenId: string,
    alertado: boolean,
  ): Promise<void> {
    await sql`
      update existencia set alertado = ${alertado}
      where producto_id = ${productoId} and almacen_id = ${almacenId}`.execute(trx);
  }

  async existencias(
    trx: Transaccion,
    filtro: FiltroExistencias,
    limite: number,
    desde: number,
  ): Promise<Existencia[]> {
    const { rows } = await sql<Existencia>`
      select p.id as "productoId", p.sku, p.nombre as producto, p.unidad,
        a.id as "almacenId", a.nombre as almacen, trim_scale(e.cantidad)::text as cantidad,
        trim_scale(e.minimo)::text as minimo, trim_scale(e.maximo)::text as maximo,
        ${BAJO} as "bajoMinimo"
      from existencia e
      join producto p on p.id = e.producto_id
      join almacen a on a.id = e.almacen_id
      where ${deExistencias(filtro)}
      order by lower(p.nombre), lower(a.nombre), p.id, a.id
      limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contarExistencias(trx: Transaccion, filtro: FiltroExistencias): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from existencia e
      join producto p on p.id = e.producto_id
      where ${deExistencias(filtro)}`.execute(trx);
    return rows[0].total;
  }

  async anotar(trx: Transaccion, empresaId: string, m: Movimiento): Promise<void> {
    await sql`
      insert into movimiento (id, empresa_id, operacion_id, producto_id, almacen_id,
        otro_almacen_id, tipo, cantidad, saldo, motivo, responsable_id, revierte_id, fecha)
      values (${m.id}, ${empresaId}, ${m.operacionId}, ${m.productoId}, ${m.almacenId},
        ${m.otroAlmacenId}, ${m.tipo}, ${m.cantidad}, ${m.saldo}, ${m.motivo},
        ${m.responsableId}, ${m.revierteId}, ${m.fecha})`.execute(trx);
  }

  async operacionDe(trx: Transaccion, movimientoId: string): Promise<Movimiento[]> {
    const { rows } = await sql<{ operacionId: string }>`
      select operacion_id as "operacionId" from movimiento
      where id = ${movimientoId}`.execute(trx);
    if (!rows[0]) return [];
    const { operacionId } = rows[0];
    // El kardex no admite `for update`: la operación se reserva con un candado propio.
    const candado = `reversion:${operacionId}`;
    await sql`select pg_advisory_xact_lock(hashtextextended(${candado}, 0))`.execute(trx);
    const filas = await sql<Movimiento>`
      select ${MOVIMIENTO} from movimiento m where m.operacion_id = ${operacionId}
      order by m.almacen_id`.execute(trx);
    return filas.rows;
  }

  async revertida(trx: Transaccion, operacionId: string): Promise<boolean> {
    const { rows } = await sql`
      select 1 from movimiento where revierte_id = ${operacionId} limit 1`.execute(trx);
    return rows.length > 0;
  }

  async kardex(
    trx: Transaccion,
    filtro: FiltroMovimientos,
    limite: number,
    desde: number,
  ): Promise<Asiento[]> {
    const { rows } = await sql<Asiento>`
      select ${MOVIMIENTO}, p.sku, p.nombre as producto, a.nombre as almacen,
        o.nombre as "otroAlmacen",
        exists (select 1 from movimiento r where r.revierte_id = m.operacion_id) as revertido
      from movimiento m
      join producto p on p.id = m.producto_id
      join almacen a on a.id = m.almacen_id
      left join almacen o on o.id = m.otro_almacen_id
      where ${deMovimientos(filtro)}
      order by m.orden desc limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contarMovimientos(trx: Transaccion, filtro: FiltroMovimientos): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from movimiento m
      where ${deMovimientos(filtro)}`.execute(trx);
    return rows[0].total;
  }

  async autoresDeMovimientos(trx: Transaccion): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select distinct responsable_id as id from movimiento`.execute(trx);
    return rows.map((f) => f.id);
  }

  async registradosPor(trx: Transaccion, usuarioId: string) {
    const { rows } = await sql<{ producto: string; tipo: string; motivo: string; fecha: Date }>`
      select p.nombre as producto, m.tipo, m.motivo, m.fecha
      from movimiento m join producto p on p.id = m.producto_id
      where m.responsable_id = ${usuarioId} order by m.orden`.execute(trx);
    return rows;
  }

  private async asegurar(
    trx: Transaccion,
    empresaId: string,
    productoId: string,
    almacenId: string,
  ): Promise<void> {
    await sql`
      insert into existencia (empresa_id, producto_id, almacen_id)
      values (${empresaId}, ${productoId}, ${almacenId})
      on conflict do nothing`.execute(trx);
  }
}
