import { Injectable } from '@nestjs/common';
import { type ColumnType, type Selectable, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import {
  type Exportacion,
  RepositorioExportaciones,
} from '../application/repositorio-exportaciones';

interface Tablas {
  exportacion: {
    id: string;
    empresa_id: string;
    usuario_id: string;
    origen: string;
    formato: Exportacion['formato'];
    filtro: ColumnType<Record<string, unknown>, string, string>;
    estado: Exportacion['estado'];
    filas: number | null;
    clave: string | null;
    intentos: number;
    reservada_hasta: Date | null;
    fecha_creacion: Date;
  };
}

const aExportacion = (f: Selectable<Tablas['exportacion']>): Exportacion => ({
  id: f.id,
  usuarioId: f.usuario_id,
  origen: f.origen,
  formato: f.formato,
  filtro: f.filtro,
  estado: f.estado,
  filas: f.filas,
  clave: f.clave,
  intentos: f.intentos,
  fechaCreacion: f.fecha_creacion,
});

@Injectable()
export class RepositorioExportacionesKysely extends RepositorioExportaciones {
  async insertar(trx: Transaccion, empresaId: string, e: Exportacion): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('exportacion')
      .values({
        id: e.id,
        empresa_id: empresaId,
        usuario_id: e.usuarioId,
        origen: e.origen,
        formato: e.formato,
        filtro: JSON.stringify(e.filtro),
        estado: e.estado,
        filas: e.filas,
        clave: e.clave,
        intentos: e.intentos,
        reservada_hasta: null,
        fecha_creacion: e.fechaCreacion,
      })
      .execute();
  }

  async buscar(trx: Transaccion, id: string): Promise<Exportacion | null> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('exportacion')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return fila ? aExportacion(fila) : null;
  }

  async reclamar(trx: Transaccion, ahora: Date, reservaHasta: Date): Promise<Exportacion | null> {
    const fila = await tablas<Tablas>(trx)
      .updateTable('exportacion')
      .set({ reservada_hasta: reservaHasta })
      .where('id', 'in', (o) =>
        o
          .selectFrom('exportacion')
          .select('id')
          .where('estado', '=', 'Pendiente')
          .where((c) => c.or([c('reservada_hasta', 'is', null), c('reservada_hasta', '<=', ahora)]))
          .orderBy('fecha_creacion')
          .limit(1)
          .forUpdate()
          .skipLocked(),
      )
      .returningAll()
      .executeTakeFirst();
    return fila ? aExportacion(fila) : null;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    cambios: Partial<Pick<Exportacion, 'estado' | 'filas' | 'clave' | 'intentos'>>,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('exportacion')
      .set({ ...cambios, reservada_hasta: null })
      .where('id', '=', id)
      .execute();
  }

  async resumenCola(trx: Transaccion): Promise<{ pendientes: number; fallidos: number }> {
    const { rows } = await sql<{ pendientes: string; fallidos: string }>`
      select count(*) filter (where estado = 'Pendiente') as pendientes,
             count(*) filter (where estado = 'Fallida') as fallidos
      from exportacion`.execute(trx);
    return { pendientes: Number(rows[0].pendientes), fallidos: Number(rows[0].fallidos) };
  }
}
