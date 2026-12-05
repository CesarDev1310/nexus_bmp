import { Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type CambiosAdjunto, type Enlace, RepositorioAdjuntos } from '../application/repositorios';
import type { Adjunto } from '../domain/solicitud';
import type { Tablas } from './tablas';

/** A partir de estos intentos el elemento se informa como fallido en la monitorización. */
const INTENTOS_FALLIDO = 5;

const aAdjunto = (f: Selectable<Tablas['adjunto']>): Adjunto => ({
  id: f.id,
  solicitudId: f.solicitud_id,
  requisito: f.requisito,
  nombre: f.nombre,
  tipo: f.tipo,
  tamano: f.tamano,
  clave: f.clave,
  sha256: f.sha256,
  analisis: f.analisis,
  intentos: f.intentos,
  sensible: f.sensible,
  autorId: f.autor_id,
  fechaCreacion: f.fecha_creacion,
  enviado: f.enviado,
  retiradoEn: f.retirado_en,
});

@Injectable()
export class RepositorioAdjuntosKysely extends RepositorioAdjuntos {
  async insertar(trx: Transaccion, empresaId: string, adjunto: Adjunto): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('adjunto')
      .values({
        id: adjunto.id,
        empresa_id: empresaId,
        solicitud_id: adjunto.solicitudId,
        requisito: adjunto.requisito,
        nombre: adjunto.nombre,
        tipo: adjunto.tipo,
        tamano: adjunto.tamano,
        clave: adjunto.clave,
        sha256: adjunto.sha256,
        analisis: adjunto.analisis,
        intentos: adjunto.intentos,
        proximo_analisis: adjunto.fechaCreacion,
        sensible: adjunto.sensible,
        autor_id: adjunto.autorId,
        fecha_creacion: adjunto.fechaCreacion,
        enviado: adjunto.enviado,
        retirado_en: adjunto.retiradoEn,
      })
      .execute();
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Adjunto | null> {
    const consulta = tablas<Tablas>(trx).selectFrom('adjunto').selectAll().where('id', '=', id);
    const fila = await (bloquear ? consulta.forNoKeyUpdate() : consulta).executeTakeFirst();
    return fila ? aAdjunto(fila) : null;
  }

  async deSolicitud(trx: Transaccion, solicitudId: string): Promise<Adjunto[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('adjunto')
      .selectAll()
      .where('solicitud_id', '=', solicitudId)
      .orderBy('fecha_creacion')
      .orderBy('id')
      .execute();
    return filas.map(aAdjunto);
  }

  async actualizar(trx: Transaccion, id: string, cambios: CambiosAdjunto): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('adjunto')
      .set({
        analisis: cambios.analisis,
        intentos: cambios.intentos,
        proximo_analisis: cambios.proximoAnalisis,
        sensible: cambios.sensible,
        enviado: cambios.enviado,
        retirado_en: cambios.retiradoEn,
      })
      .where('id', '=', id)
      .execute();
  }

  async eliminar(trx: Transaccion, id: string): Promise<void> {
    await tablas<Tablas>(trx).deleteFrom('adjunto').where('id', '=', id).execute();
  }

  async bytes(trx: Transaccion): Promise<number> {
    const { total } = await tablas<Tablas>(trx)
      .selectFrom('adjunto')
      .select((o) => o.fn.sum<string | null>('tamano').as('total'))
      .executeTakeFirstOrThrow();
    return Number(total ?? 0);
  }

  async marcarEnviados(trx: Transaccion, solicitudId: string): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('adjunto')
      .set({ enviado: true })
      .where('solicitud_id', '=', solicitudId)
      .where('retirado_en', 'is', null)
      .execute();
  }

  async reclamarPendientes(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Adjunto[]> {
    const filas = await tablas<Tablas>(trx)
      .updateTable('adjunto')
      .set({ proximo_analisis: reservaHasta })
      .where('id', 'in', (o) =>
        o
          .selectFrom('adjunto')
          .select('id')
          .where('analisis', '=', 'Pendiente')
          .where('proximo_analisis', '<=', ahora)
          .orderBy('proximo_analisis')
          .limit(limite)
          .forUpdate()
          .skipLocked(),
      )
      .returningAll()
      .execute();
    return filas.map(aAdjunto);
  }

  async resumenCola(trx: Transaccion): Promise<{ pendientes: number; fallidos: number }> {
    const { rows } = await sql<{ pendientes: string; fallidos: string }>`
      select count(*) as pendientes,
             count(*) filter (where intentos >= ${INTENTOS_FALLIDO}) as fallidos
      from adjunto where analisis = 'Pendiente'`.execute(trx);
    return { pendientes: Number(rows[0].pendientes), fallidos: Number(rows[0].fallidos) };
  }

  async guardarEnlace(
    trx: Transaccion,
    empresaId: string,
    hash: Buffer,
    enlace: Enlace,
    ahora: Date,
  ): Promise<void> {
    const db = tablas<Tablas>(trx);
    // De paso se limpian los vencidos.
    await db.deleteFrom('enlace_descarga').where('expira_en', '<', ahora).execute();
    await db
      .insertInto('enlace_descarga')
      .values({
        hash,
        empresa_id: empresaId,
        adjunto_id: enlace.adjuntoId,
        usuario_id: enlace.usuarioId,
        expira_en: enlace.expiraEn,
      })
      .execute();
  }

  async buscarEnlace(trx: Transaccion, hash: Buffer): Promise<Enlace | null> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('enlace_descarga')
      .selectAll()
      .where('hash', '=', hash)
      .executeTakeFirst();
    return fila
      ? { adjuntoId: fila.adjunto_id, usuarioId: fila.usuario_id, expiraEn: fila.expira_en }
      : null;
  }
}
