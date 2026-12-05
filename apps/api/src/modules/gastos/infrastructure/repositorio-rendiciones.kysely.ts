import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { type Gasto, RepositorioRendiciones, type Vinculo } from '../application/repositorios';
import { COLUMNAS } from './repositorio-gastos.kysely';

@Injectable()
export class RepositorioRendicionesKysely extends RepositorioRendiciones {
  async activosDe(trx: Transaccion, rendicionId: string): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select gasto_id as id from rendicion_gasto
      where rendicion_id = ${rendicionId} and activa`.execute(trx);
    return rows.map((f) => f.id);
  }

  async vigentes(trx: Transaccion, gastoIds: string[]) {
    const { rows } = await sql<{
      gastoId: string;
      id: string;
      codigo: string | null;
      asunto: string;
    }>`
      select r.gasto_id as "gastoId", s.id, s.codigo, s.asunto
      from rendicion_gasto r join solicitud s on s.id = r.rendicion_id
      where r.activa and r.gasto_id = any(${gastoIds}::uuid[])`.execute(trx);
    return new Map(rows.map(({ gastoId, ...rendicion }) => [gastoId, rendicion]));
  }

  async enlazar(trx: Transaccion, empresaId: string, v: Vinculo): Promise<void> {
    await sql`
      insert into rendicion_gasto (empresa_id, rendicion_id, gasto_id)
      values (${empresaId}, ${v.rendicionId}, ${v.gastoId})
      on conflict (rendicion_id, gasto_id) do update set activa = true`.execute(trx);
  }

  async quitar(trx: Transaccion, v: Vinculo): Promise<void> {
    await sql`
      delete from rendicion_gasto
      where rendicion_id = ${v.rendicionId} and gasto_id = ${v.gastoId}`.execute(trx);
  }

  async soltar(trx: Transaccion, rendicionId: string): Promise<void> {
    await sql`
      update rendicion_gasto set activa = false
      where rendicion_id = ${rendicionId} and activa`.execute(trx);
  }

  async comprobanteEnUso(
    trx: Transaccion,
    proveedor: string,
    numero: string,
    gastoId: string,
    rendicionId: string,
  ): Promise<boolean> {
    const { rows } = await sql<{ hay: boolean }>`
      select exists (
        select 1 from rendicion_gasto r join gasto g on g.id = r.gasto_id
        where r.activa and r.rendicion_id <> ${rendicionId} and r.gasto_id <> ${gastoId}
          and g.estado <> 'Anulado' and lower(g.proveedor) = lower(${proveedor})
          and lower(g.numero_comprobante) = lower(${numero})
      ) as hay`.execute(trx);
    return rows[0].hay;
  }

  async gastosDe(trx: Transaccion, rendicionId: string): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select gasto_id as id from rendicion_gasto
      where rendicion_id = ${rendicionId}`.execute(trx);
    return rows.map((f) => f.id);
  }

  async total(trx: Transaccion, rendicionId: string): Promise<string> {
    const { rows } = await sql<{ total: string }>`
      select coalesce(sum(g.importe_base), 0)::numeric(18,2)::text as total
      from rendicion_gasto r join gasto g on g.id = r.gasto_id
      where r.rendicion_id = ${rendicionId} and g.estado <> 'Anulado'`.execute(trx);
    return rows[0].total;
  }

  async rendibles(
    trx: Transaccion,
    usuarioId: string,
    rendicionId: string | null,
  ): Promise<Gasto[]> {
    const { rows } = await sql<Gasto>`
      select ${COLUMNAS} from gasto
      where solicitante_id = ${usuarioId}
        and not exists (
          select 1 from rendicion_gasto r
          where r.gasto_id = gasto.id and r.activa
            and r.rendicion_id is distinct from ${rendicionId}::uuid)
        and (estado = 'Borrador' or exists (
          select 1 from rendicion_gasto r
          where r.gasto_id = gasto.id and r.activa and r.rendicion_id = ${rendicionId}::uuid))
      order by fecha_creacion desc, id
      limit 200`.execute(trx);
    return rows;
  }

  async contarAbiertas(trx: Transaccion): Promise<number> {
    const { rows } = await sql<{ total: number }>`
      select count(*)::int as total
      from solicitud s join tipo_solicitud t on t.id = s.tipo_id
      where t.sistema = 'rendicion'
        and s.estado in ('Borrador', 'En revisión', 'Observada')`.execute(trx);
    return rows[0].total;
  }
}
