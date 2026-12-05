import { Injectable } from '@nestjs/common';
import type { Generated } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type ConsultaPaginada, desplazamiento } from '../../../shared/paginacion';
import {
  type Canales,
  type Notificacion,
  type NotificacionNueva,
  RepositorioNotificaciones,
  type TipoAviso,
} from '../application/repositorio-notificaciones';

interface Tablas {
  notificacion: {
    id: Generated<string>;
    empresa_id: string;
    usuario_id: string;
    tipo: TipoAviso;
    titulo: string;
    solicitud_id: string | null;
    enlace: string | null;
    clave_evento: string;
    creada: Date;
    leida_en: Date | null;
  };
  preferencia_aviso: {
    empresa_id: string;
    usuario_id: string;
    evento: TipoAviso;
    interna: boolean;
    correo: boolean;
  };
}

@Injectable()
export class RepositorioNotificacionesKysely extends RepositorioNotificaciones {
  async insertar(trx: Transaccion, empresaId: string, nueva: NotificacionNueva): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('notificacion')
      .values({
        empresa_id: empresaId,
        usuario_id: nueva.usuarioId,
        tipo: nueva.tipo,
        titulo: nueva.titulo,
        solicitud_id: nueva.solicitudId,
        enlace: nueva.enlace,
        clave_evento: nueva.claveEvento,
        creada: nueva.creada,
        leida_en: null,
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  async listar(
    trx: Transaccion,
    usuarioId: string,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Notificacion[]; total: number }> {
    const base = tablas<Tablas>(trx).selectFrom('notificacion').where('usuario_id', '=', usuarioId);
    const { total } = await base
      .select((o) => o.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    const filas = await base
      .selectAll()
      .orderBy('creada', 'desc')
      .orderBy('id')
      .limit(consulta.tamano)
      .offset(desplazamiento(consulta))
      .execute();
    return {
      total: Number(total),
      elementos: filas.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        titulo: f.titulo,
        solicitudId: f.solicitud_id,
        enlace: f.enlace ?? (f.solicitud_id ? `/solicitudes/${f.solicitud_id}` : null),
        creada: f.creada,
        leidaEn: f.leida_en,
      })),
    };
  }

  async preferencias(trx: Transaccion, usuarioId: string): Promise<Map<string, Canales>> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('preferencia_aviso')
      .select(['evento', 'interna', 'correo'])
      .where('usuario_id', '=', usuarioId)
      .execute();
    return new Map(filas.map((f) => [f.evento, { interna: f.interna, correo: f.correo }]));
  }

  async guardarPreferencia(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    evento: TipoAviso,
    canales: Canales,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('preferencia_aviso')
      .values({ empresa_id: empresaId, usuario_id: usuarioId, evento, ...canales })
      .onConflict((o) => o.columns(['usuario_id', 'evento']).doUpdateSet(canales))
      .execute();
  }

  async noLeidas(trx: Transaccion, usuarioId: string): Promise<number> {
    const { total } = await tablas<Tablas>(trx)
      .selectFrom('notificacion')
      .where('usuario_id', '=', usuarioId)
      .where('leida_en', 'is', null)
      .select((o) => o.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    return Number(total);
  }

  async marcarLeidas(
    trx: Transaccion,
    usuarioId: string,
    ahora: Date,
    id?: string,
  ): Promise<boolean> {
    let consulta = tablas<Tablas>(trx)
      .updateTable('notificacion')
      // Conserva la primera lectura.
      .set((o) => ({ leida_en: o.fn.coalesce('leida_en', o.val(ahora)) }))
      .where('usuario_id', '=', usuarioId);
    consulta = id ? consulta.where('id', '=', id) : consulta.where('leida_en', 'is', null);
    const resultado = await consulta.executeTakeFirst();
    return Number(resultado.numUpdatedRows) > 0;
  }
}
