import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type Anotacion,
  type Credencial,
  type Entrega,
  type EntregaNueva,
  type FiltroRegistro,
  type Registrada,
  RepositorioIntegraciones,
  type Webhook,
} from '../application/repositorio';
import type { EstadoEntrega } from '../domain/webhook';

const CREDENCIAL = sql`id, nombre, terminacion, alcances, limite_minuto as "limiteMinuto",
  vence_el::text as "venceEl", creada_por as "creadaPor", fecha_creacion as "fechaCreacion",
  rotada_en as "rotadaEn", revocada_en as "revocadaEn", ultimo_uso as "ultimoUso"`;

const WEBHOOK = sql`id, nombre, url, eventos, activo, version`;

const ENTREGA = sql`e.id, e.webhook_id as "webhookId", w.nombre as webhook,
  e.evento_id as "eventoId", e.tipo, e.cuerpo, e.estado, e.intentos, e.creada, e.terminada`;

const ENTREGAS = sql`entrega_webhook e join webhook w on w.id = e.webhook_id`;

const bloqueo = (bloquear: boolean) => (bloquear ? sql`for no key update` : sql``);

@Injectable()
export class RepositorioIntegracionesKysely extends RepositorioIntegraciones {
  async credenciales(trx: Transaccion): Promise<Credencial[]> {
    const { rows } = await sql<Credencial>`
      select ${CREDENCIAL} from credencial_api order by fecha_creacion desc, id`.execute(trx);
    return rows;
  }

  async credencial(trx: Transaccion, id: string, bloquear = false): Promise<Credencial | null> {
    const { rows } = await sql<Credencial>`
      select ${CREDENCIAL} from credencial_api where id = ${id}
      ${bloqueo(bloquear)}`.execute(trx);
    return rows[0] ?? null;
  }

  async porHuella(trx: Transaccion, huella: string): Promise<Credencial | null> {
    const { rows } = await sql<Credencial>`
      select ${CREDENCIAL} from credencial_api where huella = ${huella}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertarCredencial(
    trx: Transaccion,
    empresaId: string,
    c: Credencial,
    huella: string,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into credencial_api (id, empresa_id, nombre, huella, terminacion, alcances,
        limite_minuto, vence_el, creada_por, fecha_creacion)
      values (${c.id}, ${empresaId}, ${c.nombre}, ${huella}, ${c.terminacion},
        ${c.alcances}::text[], ${c.limiteMinuto}, ${c.venceEl}, ${c.creadaPor},
        ${c.fechaCreacion})
      on conflict do nothing
      returning id`.execute(trx);
    return rows.length > 0;
  }

  async rotar(
    trx: Transaccion,
    id: string,
    huella: string,
    terminacion: string,
    ahora: Date,
  ): Promise<void> {
    await sql`
      update credencial_api
      set huella = ${huella}, terminacion = ${terminacion}, rotada_en = ${ahora},
        version = version + 1
      where id = ${id}`.execute(trx);
  }

  async revocar(trx: Transaccion, id: string, actorId: string, ahora: Date): Promise<void> {
    await sql`
      update credencial_api
      set revocada_en = ${ahora}, revocada_por = ${actorId}, version = version + 1
      where id = ${id}`.execute(trx);
  }

  async usada(trx: Transaccion, id: string, ahora: Date): Promise<void> {
    await sql`update credencial_api set ultimo_uso = ${ahora} where id = ${id}`.execute(trx);
  }

  async webhooks(trx: Transaccion): Promise<Webhook[]> {
    const { rows } = await sql<Webhook>`
      select ${WEBHOOK} from webhook order by lower(nombre)`.execute(trx);
    return rows;
  }

  async webhook(trx: Transaccion, id: string, bloquear = false): Promise<Webhook | null> {
    const { rows } = await sql<Webhook>`
      select ${WEBHOOK} from webhook where id = ${id} ${bloqueo(bloquear)}`.execute(trx);
    return rows[0] ?? null;
  }

  async secretoDe(trx: Transaccion, webhookId: string): Promise<Buffer> {
    const { rows } = await sql<{ secreto: Buffer }>`
      select secreto from webhook where id = ${webhookId}`.execute(trx);
    return rows[0].secreto;
  }

  async insertarWebhook(
    trx: Transaccion,
    empresaId: string,
    w: Webhook,
    secreto: Buffer,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into webhook (id, empresa_id, nombre, url, eventos, secreto, activo, creado_por,
        fecha_creacion, version)
      values (${w.id}, ${empresaId}, ${w.nombre}, ${w.url}, ${w.eventos}::text[], ${secreto},
        ${w.activo}, ${actorId}, ${ahora}, ${w.version})
      on conflict do nothing
      returning id`.execute(trx);
    return rows.length > 0;
  }

  async nombreDeWebhookEnUso(
    trx: Transaccion,
    nombre: string,
    exceptoId: string,
  ): Promise<boolean> {
    const { rows } = await sql`
      select 1 from webhook
      where lower(nombre) = lower(${nombre}) and id <> ${exceptoId}`.execute(trx);
    return rows.length > 0;
  }

  async actualizarWebhook(
    trx: Transaccion,
    w: Webhook,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await sql`
      update webhook set nombre = ${w.nombre}, url = ${w.url}, eventos = ${w.eventos}::text[],
        activo = ${w.activo}, modificado_por = ${actorId}, fecha_modificacion = ${ahora},
        version = version + 1
      where id = ${w.id}`.execute(trx);
  }

  async cambiarSecreto(trx: Transaccion, webhookId: string, secreto: Buffer): Promise<void> {
    await sql`update webhook set secreto = ${secreto} where id = ${webhookId}`.execute(trx);
  }

  async encolar(trx: Transaccion, empresaId: string, e: EntregaNueva): Promise<void> {
    await sql`
      insert into entrega_webhook (empresa_id, webhook_id, evento_id, tipo, cuerpo, estado,
        proximo_intento, creada)
      values (${empresaId}, ${e.webhookId}, ${e.eventoId}, ${e.tipo}, ${e.cuerpo}, 'Pendiente',
        ${e.creada}, ${e.creada})
      on conflict (empresa_id, webhook_id, evento_id) do nothing`.execute(trx);
  }

  async reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Entrega[]> {
    const reclamadas = await sql<{ id: string }>`
      update entrega_webhook set proximo_intento = ${reservaHasta}
      where id in (
        select id from entrega_webhook
        where estado = 'Pendiente' and proximo_intento <= ${ahora}
        order by creada, id
        limit ${limite}
        for update skip locked
      )
      returning id`.execute(trx);
    const ids = reclamadas.rows.map((f) => f.id);
    if (ids.length === 0) return [];
    const { rows } = await sql<Entrega>`
      select ${ENTREGA} from ${ENTREGAS}
      where e.id = any(${ids}::uuid[]) order by e.creada, e.id`.execute(trx);
    return rows;
  }

  async resolver(
    trx: Transaccion,
    id: string,
    estado: EstadoEntrega,
    intentos: number,
    proximo: Date,
    terminada: Date | null,
  ): Promise<void> {
    await sql`
      update entrega_webhook set estado = ${estado}, intentos = ${intentos},
        proximo_intento = ${proximo}, terminada = ${terminada}
      where id = ${id}`.execute(trx);
  }

  async entregas(
    trx: Transaccion,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Entrega[]; total: number }> {
    const cuenta = await sql<{ total: number }>`
      select count(*)::int as total from entrega_webhook`.execute(trx);
    const { rows } = await sql<Entrega>`
      select ${ENTREGA} from ${ENTREGAS}
      order by e.creada desc, e.id limit ${limite} offset ${desde}`.execute(trx);
    return { elementos: rows, total: cuenta.rows[0].total };
  }

  async anotar(trx: Transaccion, empresaId: string, a: Anotacion): Promise<void> {
    await sql`
      insert into log_integracion (empresa_id, fecha, credencial_id, webhook_id, operacion,
        resultado, exito, error)
      values (${empresaId}, ${a.fecha}, ${a.credencialId}, ${a.webhookId}, ${a.operacion},
        ${a.resultado}, ${a.exito}, ${a.error})`.execute(trx);
  }

  async registro(
    trx: Transaccion,
    filtro: FiltroRegistro,
    desdeFecha: Date,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Registrada[]; total: number }> {
    const condiciones: RawBuilder<unknown>[] = [sql`l.fecha >= ${desdeFecha}`];
    if (filtro.credencialId) condiciones.push(sql`l.credencial_id = ${filtro.credencialId}`);
    if (filtro.webhookId) condiciones.push(sql`l.webhook_id = ${filtro.webhookId}`);
    if (filtro.soloErrores) condiciones.push(sql`not l.exito`);
    const donde = sql`from log_integracion l
      left join credencial_api c on c.id = l.credencial_id
      left join webhook w on w.id = l.webhook_id
      where ${sql.join(condiciones, sql` and `)}`;
    const cuenta = await sql<{ total: number }>`select count(*)::int as total ${donde}`.execute(
      trx,
    );
    const { rows } = await sql<Registrada>`
      select l.id, l.fecha, l.credencial_id as "credencialId", l.webhook_id as "webhookId",
        l.operacion, l.resultado, l.exito, l.error, coalesce(c.nombre, w.nombre, '') as origen
      ${donde}
      order by l.fecha desc, l.id limit ${limite} offset ${desde}`.execute(trx);
    return { elementos: rows, total: cuenta.rows[0].total };
  }

  async purgar(trx: Transaccion, anteriorA: Date): Promise<void> {
    await sql`delete from log_integracion where fecha < ${anteriorA}`.execute(trx);
    await sql`
      delete from entrega_webhook
      where estado <> 'Pendiente' and creada < ${anteriorA}`.execute(trx);
  }
}
