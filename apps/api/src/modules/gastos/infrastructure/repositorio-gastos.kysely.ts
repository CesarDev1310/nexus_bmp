import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type Duplicado,
  type FiltroGastos,
  type Gasto,
  RepositorioGastos,
  type Sumas,
  type VisibilidadGastos,
} from '../application/repositorios';
import type { EstadoGasto } from '../domain/gasto';

export const COLUMNAS = sql`id, codigo, asunto, solicitante_id as "solicitanteId",
  area_solicitante_id as "areaSolicitanteId", estado, to_char(fecha, 'YYYY-MM-DD') as fecha,
  categoria_id as "categoriaId", area_id as "areaId", centro_costo_id as "centroCostoId",
  proveedor, numero_comprobante as "numeroComprobante", importe, trim(moneda) as moneda,
  tipo_cambio as "tipoCambio", importe_base as "importeBase",
  fecha_creacion as "fechaCreacion", fecha_modificacion as "fechaModificacion", version`;

/**
 * Lo nunca enviado es solo de su autor, igual que en las solicitudes. El área de un gasto
 * alcanza a quien la ve, y también la de quien lo registró.
 */
function condiciones(visibilidad: VisibilidadGastos, filtro: FiltroGastos): RawBuilder<unknown> {
  const alcance = visibilidad.todaLaEmpresa
    ? sql`true`
    : sql`(area_id = any(${visibilidad.areas}::uuid[])
        or area_solicitante_id = any(${visibilidad.areas}::uuid[]))`;
  const todas: RawBuilder<unknown>[] = [
    sql`(solicitante_id = ${visibilidad.usuarioId} or (codigo is not null and ${alcance}))`,
  ];
  if (filtro.buscar) {
    const patron = patronBusqueda(filtro.buscar);
    todas.push(sql`(codigo ilike ${patron} or asunto ilike ${patron}
      or proveedor ilike ${patron} or numero_comprobante ilike ${patron})`);
  }
  if (filtro.estado) todas.push(sql`estado = ${filtro.estado}`);
  if (filtro.desde) todas.push(sql`fecha >= ${filtro.desde}::date`);
  if (filtro.hasta) todas.push(sql`fecha <= ${filtro.hasta}::date`);
  if (filtro.areaId) todas.push(sql`area_id = ${filtro.areaId}`);
  if (filtro.categoriaId) todas.push(sql`categoria_id = ${filtro.categoriaId}`);
  if (filtro.centroCostoId) todas.push(sql`centro_costo_id = ${filtro.centroCostoId}`);
  if (filtro.responsableId) todas.push(sql`solicitante_id = ${filtro.responsableId}`);
  return sql.join(todas, sql` and `);
}

@Injectable()
export class RepositorioGastosKysely extends RepositorioGastos {
  async guardar(trx: Transaccion, g: Gasto): Promise<void> {
    // Una referencia que el borrador escribió mal se deja vacía en vez de impedir guardarlo.
    const categoria = sql`(select id from catalogo_gasto
      where id = ${g.categoriaId}::uuid and clase = 'categoria')`;
    const area = sql`(select id from area where id = ${g.areaId}::uuid)`;
    const centro = sql`(select id from centro_costo where id = ${g.centroCostoId}::uuid)`;
    await sql`
      insert into gasto (id, empresa_id, codigo, asunto, solicitante_id, area_solicitante_id,
        estado, fecha, categoria_id, area_id, centro_costo_id, proveedor, numero_comprobante,
        importe, moneda, tipo_cambio, importe_base, fecha_creacion, fecha_modificacion, version)
      values (${g.id}, empresa_actual(), ${g.codigo}, ${g.asunto}, ${g.solicitanteId},
        ${g.areaSolicitanteId}, ${g.estado}, ${g.fecha}, ${categoria}, ${area}, ${centro},
        ${g.proveedor}, ${g.numeroComprobante}, ${g.importe}, ${g.moneda}, ${g.tipoCambio},
        ${g.importeBase}, ${g.fechaCreacion}, ${g.fechaModificacion}, ${g.version})
      on conflict (id) do update set codigo = excluded.codigo, asunto = excluded.asunto,
        area_solicitante_id = excluded.area_solicitante_id, estado = excluded.estado,
        fecha = excluded.fecha, categoria_id = excluded.categoria_id,
        area_id = excluded.area_id, centro_costo_id = excluded.centro_costo_id,
        proveedor = excluded.proveedor, numero_comprobante = excluded.numero_comprobante,
        importe = excluded.importe, moneda = excluded.moneda,
        tipo_cambio = excluded.tipo_cambio, importe_base = excluded.importe_base,
        fecha_modificacion = excluded.fecha_modificacion, version = excluded.version`.execute(trx);
  }

  async buscar(trx: Transaccion, id: string): Promise<Gasto | null> {
    const { rows } = await sql<Gasto>`
      select ${COLUMNAS} from gasto where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async listar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: FiltroGastos,
    limite: number,
    desde: number,
  ): Promise<Gasto[]> {
    const { rows } = await sql<Gasto>`
      select ${COLUMNAS} from gasto where ${condiciones(visibilidad, filtro)}
      order by fecha_creacion desc, id limit ${limite} offset ${desde}`.execute(trx);
    return rows;
  }

  async contar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: FiltroGastos,
  ): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from gasto
      where ${condiciones(visibilidad, filtro)}`.execute(trx);
    return rows[0].total;
  }

  async sumar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: Pick<FiltroGastos, 'desde' | 'hasta' | 'areaId'>,
  ): Promise<Sumas> {
    const donde = condiciones(visibilidad, { ...filtro, estado: 'Aprobado' });
    const agrupar = async (clave: RawBuilder<unknown>) =>
      (
        await sql<{ clave: string; total: string }>`
          select ${clave} as clave, sum(importe_base)::text as total from gasto
          where ${donde} group by 1 order by 1`.execute(trx)
      ).rows;
    const { rows } = await sql<{ total: string }>`
      select coalesce(sum(importe_base), 0)::numeric(18,2)::text as total from gasto
      where ${donde}`.execute(trx);
    return {
      total: rows[0].total,
      porMes: await agrupar(sql`to_char(fecha, 'YYYY-MM')`),
      porArea: await agrupar(sql`area_id`),
      porCategoria: await agrupar(sql`categoria_id`),
    };
  }

  async duplicados(trx: Transaccion, g: Gasto): Promise<Duplicado[]> {
    if (!g.proveedor || !g.numeroComprobante || g.importe === null) return [];
    const { rows } = await sql<Duplicado>`
      select id, codigo, estado, to_char(fecha, 'YYYY-MM-DD') as fecha from gasto
      where id <> ${g.id} and estado not in ('Anulado', 'Rechazado')
        and lower(proveedor) = lower(${g.proveedor})
        and lower(numero_comprobante) = lower(${g.numeroComprobante})
        and importe = ${g.importe}::numeric and moneda = ${g.moneda}
      order by fecha_creacion limit 10`.execute(trx);
    return rows;
  }

  async contarEnEstados(trx: Transaccion, estados: readonly EstadoGasto[]): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total from gasto
      where estado = any(${[...estados]}::text[])`.execute(trx);
    return rows[0].total;
  }
}
