import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { type CambiosCotizacion, RepositorioCotizaciones } from '../application/repositorios';
import type { Cotizacion } from '../domain/cotizacion';

const COLUMNAS_COTIZACION = sql`id, solicitud_id as "solicitudId",
  proveedor_id as "proveedorId", estado, precio, moneda, tipo_cambio as "tipoCambio",
  precio_base as "precioBase", plazo_dias as "plazoDias", condiciones,
  to_char(vigente_hasta, 'YYYY-MM-DD') as "vigenteHasta", justificacion,
  solicitada_en as "solicitadaEn", creado_por as "creadoPor", version`;

const NOMBRES: Record<keyof CambiosCotizacion, string> = {
  estado: 'estado',
  precio: 'precio',
  moneda: 'moneda',
  tipoCambio: 'tipo_cambio',
  precioBase: 'precio_base',
  plazoDias: 'plazo_dias',
  condiciones: 'condiciones',
  vigenteHasta: 'vigente_hasta',
  justificacion: 'justificacion',
};

@Injectable()
export class RepositorioCotizacionesKysely extends RepositorioCotizaciones {
  async deSolicitud(trx: Transaccion, solicitudId: string): Promise<Cotizacion[]> {
    const { rows } = await sql<Cotizacion>`
      select ${COLUMNAS_COTIZACION} from cotizacion where solicitud_id = ${solicitudId}
      order by solicitada_en, id`.execute(trx);
    return rows;
  }

  async buscar(trx: Transaccion, id: string): Promise<Cotizacion | null> {
    const { rows } = await sql<Cotizacion>`
      select ${COLUMNAS_COTIZACION} from cotizacion where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertar(trx: Transaccion, empresaId: string, c: Cotizacion): Promise<boolean> {
    const { rows } = await sql`
      insert into cotizacion (id, empresa_id, solicitud_id, proveedor_id, estado,
        solicitada_en, creado_por, fecha_creacion, version)
      values (${c.id}, ${empresaId}, ${c.solicitudId}, ${c.proveedorId}, ${c.estado},
        ${c.solicitadaEn}, ${c.creadoPor}, ${c.solicitadaEn}, ${c.version})
      on conflict (empresa_id, solicitud_id, proveedor_id) do nothing
      returning id`.execute(trx);
    return rows.length > 0;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    cambios: CambiosCotizacion,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    const asignaciones = Object.entries(cambios).map(
      ([campo, valor]) => sql`${sql.ref(NOMBRES[campo as keyof CambiosCotizacion])} = ${valor}`,
    );
    await sql`
      update cotizacion set ${sql.join(asignaciones)}, modificado_por = ${actorId},
        fecha_modificacion = ${ahora}, version = version + 1
      where id = ${id}`.execute(trx);
  }
}
