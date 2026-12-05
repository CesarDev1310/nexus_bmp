import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type CambiosOrden,
  type FiltroOrdenes,
  type OrdenVisible,
  type RecepcionGuardada,
  type RecepcionNueva,
  RepositorioOrdenes,
  type VisibilidadOrdenes,
} from '../application/repositorios';
import type { EstadoOrden, LineaOrden, OrdenConLineas } from '../domain/orden';

const ORDEN = sql`o.id, o.codigo, o.solicitud_id as "solicitudId", o.proveedor_id as "proveedorId",
  o.estado, o.moneda, o.tipo_cambio as "tipoCambio", o.total, o.total_base as "totalBase",
  o.observaciones, o.motivo, o.emitida_en as "emitidaEn", o.creado_por as "creadoPor",
  o.fecha_creacion as "fechaCreacion", o.version`;

/** La visibilidad depende de la solicitud de la que sale la orden. */
const VISIBLE = sql`${ORDEN}, s.codigo as "solicitudCodigo", s.solicitante_id as "solicitanteId",
  s.area_id as "areaId"`;

const DESDE = sql`orden_compra o
  join solicitud s on s.id = o.solicitud_id
  join proveedor p on p.id = o.proveedor_id`;

const COLUMNAS: Record<keyof CambiosOrden, string> = {
  proveedorId: 'proveedor_id',
  estado: 'estado',
  moneda: 'moneda',
  tipoCambio: 'tipo_cambio',
  total: 'total',
  totalBase: 'total_base',
  observaciones: 'observaciones',
  motivo: 'motivo',
  emitidaEn: 'emitida_en',
};

type SinLineas<T> = Omit<T, 'lineas'>;

@Injectable()
export class RepositorioOrdenesKysely extends RepositorioOrdenes {
  async listar(
    trx: Transaccion,
    visibilidad: VisibilidadOrdenes,
    filtro: FiltroOrdenes,
    limite: number,
    desde: number,
  ): Promise<{ ordenes: OrdenVisible[]; total: number }> {
    const condiciones: RawBuilder<unknown>[] = [sql`true`];
    if (!visibilidad.todaLaEmpresa) {
      condiciones.push(sql`(o.creado_por = ${visibilidad.usuarioId}
        or s.solicitante_id = ${visibilidad.usuarioId}
        or s.area_id = any(${visibilidad.areas}::uuid[]))`);
    }
    if (filtro.buscar) {
      const patron = patronBusqueda(filtro.buscar);
      condiciones.push(sql`(o.codigo ilike ${patron} or p.razon_social ilike ${patron})`);
    }
    if (filtro.estado) condiciones.push(sql`o.estado = ${filtro.estado}`);
    if (filtro.proveedorId) condiciones.push(sql`o.proveedor_id = ${filtro.proveedorId}`);
    if (filtro.solicitudId) condiciones.push(sql`o.solicitud_id = ${filtro.solicitudId}`);
    const donde = sql.join(condiciones, sql` and `);

    const { rows } = await sql<SinLineas<OrdenVisible>>`
      select ${VISIBLE} from ${DESDE} where ${donde}
      order by o.fecha_creacion desc, o.codigo desc
      limit ${limite} offset ${desde}`.execute(trx);
    const cuenta = await sql<{ total: number }>`
      select count(*)::int as total from ${DESDE} where ${donde}`.execute(trx);
    return { ordenes: await this.conLineas(trx, rows), total: cuenta.rows[0].total };
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<OrdenVisible | null> {
    const { rows } = await sql<SinLineas<OrdenVisible>>`
      select ${VISIBLE} from ${DESDE} where o.id = ${id}
      ${bloquear ? sql`for no key update of o` : sql``}`.execute(trx);
    return (await this.conLineas(trx, rows))[0] ?? null;
  }

  async deSolicitudes(trx: Transaccion, solicitudIds: string[]): Promise<OrdenConLineas[]> {
    const { rows } = await sql<SinLineas<OrdenConLineas>>`
      select ${ORDEN} from orden_compra o
      where o.solicitud_id = any(${solicitudIds}::uuid[])`.execute(trx);
    return this.conLineas(trx, rows);
  }

  async insertar(trx: Transaccion, empresaId: string, o: OrdenConLineas): Promise<void> {
    await sql`
      insert into orden_compra (id, empresa_id, codigo, solicitud_id, proveedor_id, estado,
        moneda, tipo_cambio, total, total_base, observaciones, creado_por, fecha_creacion,
        version)
      values (${o.id}, ${empresaId}, ${o.codigo}, ${o.solicitudId}, ${o.proveedorId},
        ${o.estado}, ${o.moneda}, ${o.tipoCambio}, ${o.total}, ${o.totalBase},
        ${o.observaciones}, ${o.creadoPor}, ${o.fechaCreacion}, ${o.version})`.execute(trx);
    await this.insertarLineas(trx, empresaId, o.id, o.lineas);
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    cambios: CambiosOrden,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    const asignaciones = Object.entries(cambios).map(
      ([campo, valor]) => sql`${sql.ref(COLUMNAS[campo as keyof CambiosOrden])} = ${valor}`,
    );
    await sql`
      update orden_compra set ${sql.join(asignaciones)}, modificado_por = ${actorId},
        fecha_modificacion = ${ahora}, version = version + 1
      where id = ${id}`.execute(trx);
  }

  async reemplazarLineas(
    trx: Transaccion,
    empresaId: string,
    ordenId: string,
    lineas: LineaOrden[],
  ): Promise<void> {
    await sql`delete from linea_orden where orden_id = ${ordenId}`.execute(trx);
    await this.insertarLineas(trx, empresaId, ordenId, lineas);
  }

  async contar(trx: Transaccion, estados: readonly EstadoOrden[]): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from orden_compra
      where estado = any(${[...estados]}::text[])`.execute(trx);
    return rows[0].total;
  }

  async insertarRecepcion(trx: Transaccion, empresaId: string, r: RecepcionNueva): Promise<void> {
    await sql`
      insert into recepcion (id, empresa_id, orden_id, fecha, observaciones, registrado_por,
        fecha_registro)
      values (${r.id}, ${empresaId}, ${r.ordenId}, ${r.fecha}, ${r.observaciones},
        ${r.registradoPor}, ${r.fechaRegistro})`.execute(trx);
    for (const l of r.lineas) {
      await sql`
        insert into recepcion_linea (empresa_id, recepcion_id, numero, cantidad, producto_id,
          almacen_id)
        values (${empresaId}, ${r.id}, ${l.numero}, ${l.cantidad}, ${l.productoId},
          ${l.almacenId})`.execute(trx);
    }
    for (const [numero, recibida] of r.acumulado) {
      await sql`
        update linea_orden set recibida = ${recibida}
        where orden_id = ${r.ordenId} and numero = ${numero}`.execute(trx);
    }
  }

  async recepciones(trx: Transaccion, ordenId: string): Promise<RecepcionGuardada[]> {
    const { rows } = await sql<Omit<RecepcionGuardada, 'lineas'>>`
      select id, to_char(fecha, 'YYYY-MM-DD') as fecha, observaciones,
        registrado_por as "registradoPor", fecha_registro as "fechaRegistro"
      from recepcion where orden_id = ${ordenId}
      order by fecha_registro, id`.execute(trx);
    if (rows.length === 0) return [];
    const lineas = await sql<RecepcionGuardada['lineas'][number] & { recepcionId: string }>`
      select l.recepcion_id as "recepcionId", l.numero, l.cantidad, p.sku as producto,
        a.nombre as almacen
      from recepcion_linea l
      left join producto p on p.id = l.producto_id
      left join almacen a on a.id = l.almacen_id
      where l.recepcion_id = any(${rows.map((r) => r.id)}::uuid[])
      order by l.numero`.execute(trx);
    return rows.map((recepcion) => ({
      ...recepcion,
      lineas: lineas.rows
        .filter((l) => l.recepcionId === recepcion.id)
        .map(({ numero, cantidad, producto, almacen }) => ({
          numero,
          cantidad,
          producto,
          almacen,
        })),
    }));
  }

  async hayAlguna(trx: Transaccion): Promise<boolean> {
    const { rows } = await sql<{ hay: boolean }>`
      select exists (select 1 from orden_compra) as hay`.execute(trx);
    return rows[0].hay;
  }

  private async insertarLineas(
    trx: Transaccion,
    empresaId: string,
    ordenId: string,
    lineas: LineaOrden[],
  ): Promise<void> {
    for (const l of lineas) {
      await sql`
        insert into linea_orden (empresa_id, orden_id, linea_solicitud, numero, clase,
          descripcion, unidad, cantidad, precio, tasa, recibida)
        values (${empresaId}, ${ordenId}, ${l.lineaSolicitud}, ${l.numero}, ${l.clase},
          ${l.descripcion}, ${l.unidad}, ${l.cantidad}, ${l.precio}, ${l.tasa},
          ${l.recibida})`.execute(trx);
    }
  }

  private async conLineas<T extends { id: string }>(
    trx: Transaccion,
    ordenes: T[],
  ): Promise<(T & { lineas: LineaOrden[] })[]> {
    if (ordenes.length === 0) return [];
    const { rows } = await sql<LineaOrden & { ordenId: string }>`
      select orden_id as "ordenId", linea_solicitud as "lineaSolicitud", numero, clase,
        descripcion, unidad, cantidad, precio, tasa, recibida
      from linea_orden
      where orden_id = any(${ordenes.map((o) => o.id)}::uuid[])
      order by numero`.execute(trx);
    return ordenes.map((orden) => ({
      ...orden,
      lineas: rows
        .filter((l) => l.ordenId === orden.id)
        .map(({ ordenId, ...linea }) => {
          void ordenId;
          return linea;
        }),
    }));
  }
}
