import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { RepositorioDelegaciones } from '../application/repositorios';
import type { Delegacion } from '../domain/delegacion';
import type { Tablas } from './tablas';

/** Las fechas se leen como texto: un `date` no tiene zona horaria. */
const base = (trx: Transaccion) =>
  tablas<Tablas>(trx)
    .selectFrom('delegacion')
    .select([
      'id',
      'titular_id as titularId',
      'delegado_id as delegadoId',
      sql<string>`to_char(desde, 'YYYY-MM-DD')`.as('desde'),
      sql<string>`to_char(hasta, 'YYYY-MM-DD')`.as('hasta'),
      'fecha_creacion as fechaCreacion',
      'anulada_en as anuladaEn',
    ]);

@Injectable()
export class RepositorioDelegacionesKysely extends RepositorioDelegaciones {
  async insertar(trx: Transaccion, empresaId: string, delegacion: Delegacion): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('delegacion')
      .values({
        id: delegacion.id,
        empresa_id: empresaId,
        titular_id: delegacion.titularId,
        delegado_id: delegacion.delegadoId,
        desde: delegacion.desde,
        hasta: delegacion.hasta,
        fecha_creacion: delegacion.fechaCreacion,
        anulada_en: delegacion.anuladaEn,
      })
      .execute();
  }

  async buscar(trx: Transaccion, id: string): Promise<Delegacion | null> {
    return (await base(trx).where('id', '=', id).executeTakeFirst()) ?? null;
  }

  de(trx: Transaccion, usuarioId: string): Promise<Delegacion[]> {
    return base(trx)
      .where((o) => o.or([o('titular_id', '=', usuarioId), o('delegado_id', '=', usuarioId)]))
      .orderBy('fecha_creacion', 'desc')
      .orderBy('id')
      .limit(100)
      .execute();
  }

  abiertas(trx: Transaccion, hoy: string): Promise<Delegacion[]> {
    return base(trx).where('anulada_en', 'is', null).where('hasta', '>=', hoy).execute();
  }

  vigentes(trx: Transaccion, hoy: string): Promise<Delegacion[]> {
    return base(trx)
      .where('anulada_en', 'is', null)
      .where('desde', '<=', hoy)
      .where('hasta', '>=', hoy)
      .execute();
  }

  async anular(trx: Transaccion, id: string, ahora: Date): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('delegacion')
      .set({ anulada_en: ahora })
      .where('id', '=', id)
      .execute();
  }
}
