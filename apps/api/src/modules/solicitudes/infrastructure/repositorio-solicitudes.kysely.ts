import { Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { EventosDeNegocio, type TipoDeHecho } from '../../../shared/eventos-negocio';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type CambiosEtapa,
  type CambiosSolicitud,
  type Fila,
  type Filtro,
  type Orden,
  RepositorioSolicitudes,
  type Resumen,
} from '../application/repositorios';
import { TiposDeSistema } from '../application/tipos-de-sistema';
import {
  DECISIONES,
  ESTADOS_ABIERTOS,
  type EstadoSolicitud,
  type Etapa,
  type Evento,
  type Resultado,
  type Solicitud,
} from '../domain/solicitud';
import type { EtapaMedida } from '../domain/indicadores';
import type { Tablas } from './tablas';

const aSolicitud = (f: Selectable<Tablas['solicitud']>): Solicitud => ({
  id: f.id,
  codigo: f.codigo,
  tipoId: f.tipo_id,
  tipoVersion: f.tipo_version,
  flujoVersion: f.flujo_version,
  ruta: f.ruta,
  solicitanteId: f.solicitante_id,
  areaId: f.area_id,
  centroCostoId: f.centro_costo_id,
  estado: f.estado,
  asunto: f.asunto,
  valores: f.valores,
  importe: f.importe,
  moneda: f.moneda?.trim() ?? null,
  tipoCambio: f.tipo_cambio,
  conImportes: f.con_importes,
  ronda: f.ronda,
  etapaActual: f.etapa_actual,
  enviado: f.enviado,
  fechaCreacion: f.fecha_creacion,
  fechaEnvio: f.fecha_envio,
  fechaActualizacion: f.fecha_actualizacion,
  version: f.version,
});

/** Los estados en los que el autor todavía escribe. */
const EN_PREPARACION: readonly EstadoSolicitud[] = ['Borrador', 'Observada'];

const cambioDeDatos = (antes: Solicitud, despues: Solicitud): boolean =>
  antes.asunto !== despues.asunto ||
  JSON.stringify(antes.valores) !== JSON.stringify(despues.valores);

/** Todo menos el identificador y la fecha de creación. */
const columnas = (s: Solicitud) => ({
  codigo: s.codigo,
  tipo_id: s.tipoId,
  tipo_version: s.tipoVersion,
  flujo_version: s.flujoVersion,
  ruta: s.ruta,
  solicitante_id: s.solicitanteId,
  area_id: s.areaId,
  centro_costo_id: s.centroCostoId,
  estado: s.estado,
  asunto: s.asunto,
  valores: JSON.stringify(s.valores),
  importe: s.importe,
  moneda: s.moneda,
  tipo_cambio: s.tipoCambio,
  con_importes: s.conImportes,
  ronda: s.ronda,
  etapa_actual: s.etapaActual,
  enviado: s.enviado ? JSON.stringify(s.enviado) : null,
  fecha_envio: s.fechaEnvio,
  fecha_actualizacion: s.fechaActualizacion,
  version: s.version,
});

const aEtapa = (f: Selectable<Tablas['etapa']>): Etapa => ({
  id: f.id,
  solicitudId: f.solicitud_id,
  ronda: f.ronda,
  numero: f.numero,
  definicion: f.definicion,
  estado: f.estado,
  aprobadores: f.aprobadores,
  asignados: f.asignados,
  origen: f.origen,
  inicio: f.inicio,
  venceEn: f.vence_en,
  vencidaNotificadaEn: f.vencida_notificada_en,
  decididoPor: f.decidido_por,
  decididoEn: f.decidido_en,
});

const aEvento = (f: Selectable<Tablas['solicitud_evento']>): Evento => ({
  tipo: f.tipo,
  usuarioId: f.usuario_id,
  fecha: f.fecha,
  ronda: f.ronda,
  etapa: f.etapa,
  comentario: f.comentario,
  detalle: f.detalle,
});

const ORDEN: Record<Orden, ReturnType<typeof sql>> = {
  reciente: sql`s.fecha_creacion desc, s.id`,
  antiguo: sql`s.fecha_creacion asc, s.id`,
  codigo: sql`s.codigo asc nulls last, s.id`,
  codigo_desc: sql`s.codigo desc nulls last, s.id`,
};

/** `e` es la etapa anterior de la misma ronda: quien la decidió no decide esta. */
const decidioAnterior = (usuarioId: string) => sql`exists (select 1 from etapa p
  where p.solicitud_id = s.id and p.ronda = e.ronda and p.numero = e.numero - 1
    and p.decidido_por = ${usuarioId})`;

/** Lo asignado que no delegó, más lo que recibe de quienes delegaron en esa persona. */
function pendiente({ titulares = [], delegadoEn }: Filtro, usuarioId: string) {
  const asignada = sql`${usuarioId}::uuid = any(e.aprobadores)`;
  const propias = delegadoEn
    ? sql`${asignada} and (s.solicitante_id = ${delegadoEn} or ${decidioAnterior(delegadoEn)})`
    : asignada;
  const recibidas = sql`e.aprobadores && ${titulares}::uuid[]
    and s.solicitante_id <> ${usuarioId} and not ${decidioAnterior(usuarioId)}`;
  return sql`((${propias}) or (${recibidas}))`;
}

/**
 * Condiciones compartidas por el listado, el conteo, el resumen y la exportación: así las
 * cifras coinciden (HU-014 CA3). `e` es la etapa activa.
 */
function desde(filtro: Filtro) {
  const condiciones = [sql`true`];
  const { visibilidad } = filtro;
  if (visibilidad) {
    // Lo nunca enviado es solo de su autor.
    const alcance = visibilidad.todaLaEmpresa
      ? sql`true`
      : sql`s.area_id = any(${visibilidad.areas}::uuid[])`;
    condiciones.push(
      sql`(s.solicitante_id = ${visibilidad.usuarioId} or (s.codigo is not null and ${alcance}))`,
    );
  }
  if (filtro.codigo) condiciones.push(sql`s.codigo ilike ${patronBusqueda(filtro.codigo)}`);
  if (filtro.buscar) {
    const patron = patronBusqueda(filtro.buscar);
    condiciones.push(sql`(s.codigo ilike ${patron} or s.asunto ilike ${patron})`);
  }
  if (filtro.tipoId) condiciones.push(sql`s.tipo_id = ${filtro.tipoId}`);
  if (filtro.estado) condiciones.push(sql`s.estado = ${filtro.estado}`);
  const dia = sql`(s.fecha_creacion at time zone ${filtro.zonaHoraria})::date`;
  if (filtro.desde) condiciones.push(sql`${dia} >= ${filtro.desde}::date`);
  if (filtro.hasta) condiciones.push(sql`${dia} <= ${filtro.hasta}::date`);
  if (filtro.areaId) condiciones.push(sql`s.area_id = ${filtro.areaId}`);
  if (filtro.solicitanteId) condiciones.push(sql`s.solicitante_id = ${filtro.solicitanteId}`);
  if (filtro.aprobadorId) {
    const id = filtro.aprobadorId;
    condiciones.push(sql`exists (select 1 from etapa x where x.solicitud_id = s.id
      and (x.decidido_por = ${id} or (x.estado = 'Activa' and ${id}::uuid = any(x.aprobadores))))`);
  }
  if (filtro.pendienteDe) condiciones.push(pendiente(filtro, filtro.pendienteDe));
  if (filtro.sinAprobador) condiciones.push(sql`cardinality(e.aprobadores) = 0`);
  if (filtro.vencida !== undefined) {
    const vencida = sql`coalesce(e.vence_en < ${filtro.ahora}, false)`;
    condiciones.push(filtro.vencida ? vencida : sql`not ${vencida}`);
  }
  return sql`from solicitud s
    join tipo_solicitud t on t.id = s.tipo_id
    left join etapa e on e.solicitud_id = s.id and e.estado = 'Activa'
    where ${sql.join(condiciones, sql` and `)}`;
}

type FilaSql = Selectable<Tablas['solicitud']> & {
  tipo_nombre: string;
  aprobadores_activos: string[] | null;
  vence_en: Date | null;
};

@Injectable()
export class RepositorioSolicitudesKysely extends RepositorioSolicitudes {
  constructor(
    private readonly sistemas: TiposDeSistema,
    private readonly hechos: EventosDeNegocio,
  ) {
    super();
  }

  /** Todo cambio de una solicitud pasa por aquí: se avisa a quien proyecta su tipo. */
  private async avisarCambio(trx: Transaccion, solicitud: Solicitud): Promise<void> {
    const observados = this.sistemas.observados();
    if (observados.length === 0) return;
    const tipo = await tablas<Tablas>(trx)
      .selectFrom('tipo_solicitud')
      .select(['sistema', 'empresa_id'])
      .where('id', '=', solicitud.tipoId)
      .executeTakeFirst();
    if (tipo?.sistema && observados.includes(tipo.sistema)) {
      await this.sistemas.cambiada(trx, tipo.sistema, tipo.empresa_id, solicitud);
    }
  }

  async insertar(trx: Transaccion, empresaId: string, solicitud: Solicitud): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('solicitud')
      .values({
        ...columnas(solicitud),
        id: solicitud.id,
        empresa_id: empresaId,
        fecha_creacion: solicitud.fechaCreacion,
      })
      .execute();
    await this.avisarCambio(trx, solicitud);
    await this.emitir(trx, solicitud, 'creacion');
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Solicitud | null> {
    const consulta = tablas<Tablas>(trx).selectFrom('solicitud').selectAll().where('id', '=', id);
    const fila = await (bloquear ? consulta.forNoKeyUpdate() : consulta).executeTakeFirst();
    return fila ? aSolicitud(fila) : null;
  }

  async actualizar(
    trx: Transaccion,
    solicitud: Solicitud,
    cambios: CambiosSolicitud,
    ahora: Date,
  ): Promise<Solicitud> {
    const nueva = {
      ...solicitud,
      ...cambios,
      fechaActualizacion: ahora,
      version: solicitud.version + 1,
    };
    await tablas<Tablas>(trx)
      .updateTable('solicitud')
      .set(columnas(nueva))
      .where('id', '=', solicitud.id)
      .execute();
    await this.avisarCambio(trx, nueva);
    if (nueva.estado !== solicitud.estado) {
      await this.emitir(trx, nueva, 'cambio_estado');
    } else if (!EN_PREPARACION.includes(nueva.estado) && cambioDeDatos(solicitud, nueva)) {
      // El autoguardado de borradores y correcciones no es una actualización (HU-038 CA1).
      await this.emitir(trx, nueva, 'actualizacion');
    }
    return nueva;
  }

  private emitir(trx: Transaccion, s: Solicitud, evento: TipoDeHecho): Promise<void> {
    const importe = s.importe === null ? null : Number(s.importe) * Number(s.tipoCambio ?? 1);
    return this.hechos.emitir(trx, {
      entidad: 'solicitud',
      entidadId: s.id,
      evento,
      version: s.version,
      datos: {
        tipoId: s.tipoId,
        estado: s.estado,
        areaId: s.areaId,
        importe: importe === null ? null : importe.toFixed(2),
        codigo: s.codigo,
        solicitanteId: s.solicitanteId,
      },
    });
  }

  /** La fila queda bloqueada hasta confirmar: dos envíos no repiten número. */
  async siguienteCorrelativo(
    trx: Transaccion,
    empresaId: string,
    documento: string,
    anio: number,
  ): Promise<number> {
    const { rows } = await sql<{ ultimo: number }>`
      insert into correlativo (empresa_id, documento, anio, ultimo)
      values (${empresaId}, ${documento}, ${anio}, 1)
      on conflict (empresa_id, documento, anio) do update set ultimo = correlativo.ultimo + 1
      returning ultimo`.execute(trx);
    return rows[0].ultimo;
  }

  async listar(
    trx: Transaccion,
    filtro: Filtro,
    orden: Orden,
    limite: number,
    desplazamiento: number,
  ): Promise<Fila[]> {
    const { rows } = await sql<FilaSql>`
      select s.*, t.nombre as tipo_nombre, e.aprobadores as aprobadores_activos, e.vence_en
      ${desde(filtro)}
      order by ${ORDEN[orden]}
      limit ${limite} offset ${desplazamiento}`.execute(trx);
    return rows.map((f) => ({
      ...aSolicitud(f),
      tipoNombre: f.tipo_nombre,
      aprobadores: f.aprobadores_activos ?? [],
      venceEn: f.vence_en,
      vencida: f.vence_en !== null && f.vence_en < filtro.ahora,
    }));
  }

  async contar(trx: Transaccion, filtro: Filtro): Promise<number> {
    const { rows } = await sql<{ total: string }>`
      select count(*) as total ${desde(filtro)}`.execute(trx);
    return Number(rows[0].total);
  }

  async resumen(trx: Transaccion, filtro: Filtro): Promise<Resumen> {
    const { rows } = await sql<Record<keyof Resumen, string>>`
      select
        count(*) filter (where s.estado = 'En revisión') as pendientes,
        count(*) filter (where s.estado = 'Observada') as observadas,
        count(*) filter (where s.estado = 'Aprobada') as aprobadas,
        count(*) filter (where s.estado = 'Rechazada') as rechazadas,
        count(*) filter (where e.vence_en < ${filtro.ahora}) as vencidas,
        count(*) filter (where s.estado in
          ('En revisión', 'Observada', 'Aprobada', 'Rechazada')) as total
      ${desde(filtro)}`.execute(trx);
    const [f] = rows;
    return {
      pendientes: Number(f.pendientes),
      observadas: Number(f.observadas),
      aprobadas: Number(f.aprobadas),
      rechazadas: Number(f.rechazadas),
      vencidas: Number(f.vencidas),
      total: Number(f.total),
    };
  }

  async etapaActiva(trx: Transaccion, solicitudId: string): Promise<Etapa | null> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('etapa')
      .selectAll()
      .where('solicitud_id', '=', solicitudId)
      .where('estado', '=', 'Activa')
      .executeTakeFirst();
    return fila ? aEtapa(fila) : null;
  }

  async etapas(trx: Transaccion, solicitudId: string): Promise<Etapa[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('etapa')
      .selectAll()
      .where('solicitud_id', '=', solicitudId)
      .orderBy('inicio', 'desc')
      .orderBy('numero', 'desc')
      .execute();
    return filas.map(aEtapa);
  }

  async etapasActivas(trx: Transaccion): Promise<Etapa[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('etapa')
      .selectAll()
      .where('estado', '=', 'Activa')
      // Orden fijo para que dos cambios simultáneos bloqueen en la misma secuencia.
      .orderBy('solicitud_id')
      .execute();
    return filas.map(aEtapa);
  }

  async insertarEtapa(trx: Transaccion, empresaId: string, etapa: Etapa): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('etapa')
      .values({
        id: etapa.id,
        empresa_id: empresaId,
        solicitud_id: etapa.solicitudId,
        ronda: etapa.ronda,
        numero: etapa.numero,
        definicion: JSON.stringify(etapa.definicion),
        estado: etapa.estado,
        aprobadores: etapa.aprobadores,
        asignados: etapa.asignados,
        origen: etapa.origen,
        inicio: etapa.inicio,
        vence_en: etapa.venceEn,
        vencida_notificada_en: etapa.vencidaNotificadaEn,
        decidido_por: etapa.decididoPor,
        decidido_en: etapa.decididoEn,
      })
      .execute();
  }

  async actualizarEtapa(trx: Transaccion, id: string, cambios: CambiosEtapa): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('etapa')
      .set({
        estado: cambios.estado,
        aprobadores: cambios.aprobadores,
        asignados: cambios.asignados,
        origen: cambios.origen,
        vencida_notificada_en: cambios.vencidaNotificadaEn,
        decidido_por: cambios.decididoPor,
        decidido_en: cambios.decididoEn,
        vence_en: cambios.venceEn,
      })
      .where('id', '=', id)
      .execute();
  }

  async etapasPorAvisar(trx: Transaccion, ahora: Date): Promise<Etapa[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('etapa')
      .selectAll()
      .where('estado', '=', 'Activa')
      .where('vence_en', '<', ahora)
      .where('vencida_notificada_en', 'is', null)
      .orderBy('solicitud_id')
      .execute();
    return filas.map(aEtapa);
  }

  async etapasConPlazoDesde(trx: Transaccion, instante: Date): Promise<Etapa[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('etapa')
      .selectAll()
      .where('estado', '=', 'Activa')
      .where('vence_en', '>=', instante)
      .orderBy('solicitud_id')
      .forNoKeyUpdate()
      .execute();
    return filas.map(aEtapa);
  }

  async sumarPausa(trx: Transaccion, pausadaDesde: Date, ahora: Date): Promise<void> {
    await sql`
      update etapa
      set pausado_ms = pausado_ms + floor(extract(epoch from
        (${ahora}::timestamptz - greatest(inicio, ${pausadaDesde}::timestamptz))) * 1000)
      where estado = 'Activa'`.execute(trx);
  }

  async etapasMedibles(
    trx: Transaccion,
    filtro: Parameters<RepositorioSolicitudes['etapasMedibles']>[1],
  ): Promise<EtapaMedida[]> {
    const condiciones = [sql`s.estado <> 'Cancelada'`, sql`e.estado <> 'Anulada'`];
    const dia = sql`(e.inicio at time zone ${filtro.zonaHoraria})::date`;
    if (filtro.desde) condiciones.push(sql`${dia} >= ${filtro.desde}::date`);
    if (filtro.hasta) condiciones.push(sql`${dia} <= ${filtro.hasta}::date`);
    if (filtro.areaId) condiciones.push(sql`s.area_id = ${filtro.areaId}`);
    if (filtro.tipoId) condiciones.push(sql`s.tipo_id = ${filtro.tipoId}`);
    if (filtro.areas) condiciones.push(sql`s.area_id = any(${filtro.areas}::uuid[])`);
    const { rows } = await sql<Omit<EtapaMedida, 'pausadoMs'> & { pausadoMs: string }>`
      select s.tipo_id as "tipoId", s.area_id as "areaId", e.estado, e.aprobadores,
             e.decidido_por as "decididoPor", e.inicio, e.decidido_en as "decididoEn",
             e.vence_en as "venceEn", e.pausado_ms as "pausadoMs"
      from etapa e join solicitud s on s.id = e.solicitud_id
      where ${sql.join(condiciones, sql` and `)}`.execute(trx);
    return rows.map((f) => ({ ...f, pausadoMs: Number(f.pausadoMs) }));
  }

  async anotar(
    trx: Transaccion,
    empresaId: string,
    solicitudId: string,
    evento: Evento,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('solicitud_evento')
      .values({
        empresa_id: empresaId,
        solicitud_id: solicitudId,
        tipo: evento.tipo,
        usuario_id: evento.usuarioId,
        fecha: evento.fecha,
        ronda: evento.ronda,
        etapa: evento.etapa,
        comentario: evento.comentario,
        detalle: JSON.stringify(evento.detalle),
      })
      .execute();
  }

  async eventos(trx: Transaccion, solicitudId: string): Promise<Evento[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('solicitud_evento')
      .selectAll()
      .where('solicitud_id', '=', solicitudId)
      .orderBy('id')
      .execute();
    return filas.map(aEvento);
  }

  async ultimaDecision(
    trx: Transaccion,
    solicitudId: string,
    usuarioId: string,
  ): Promise<(Evento & { tipo: Resultado }) | null> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('solicitud_evento')
      .selectAll()
      .where('solicitud_id', '=', solicitudId)
      .where('usuario_id', '=', usuarioId)
      .where('tipo', 'in', [...DECISIONES])
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst();
    return fila ? (aEvento(fila) as Evento & { tipo: Resultado }) : null;
  }

  async fueAsignado(trx: Transaccion, solicitudId: string, usuarioId: string): Promise<boolean> {
    const { rows } = await sql<{ si: boolean }>`
      select exists (select 1 from etapa where solicitud_id = ${solicitudId}
        and ${usuarioId}::uuid = any(asignados)) as si`.execute(trx);
    return rows[0].si;
  }

  async contarAbiertas(
    trx: Transaccion,
    area?: { id: string; integrantes: string[] },
  ): Promise<number> {
    let consulta = tablas<Tablas>(trx)
      .selectFrom('solicitud')
      .where('estado', 'in', [...ESTADOS_ABIERTOS]);
    if (area) {
      consulta = consulta.where(
        sql<boolean>`(area_id = ${area.id}
          or (area_id is null and solicitante_id = any(${area.integrantes}::uuid[])))`,
      );
    }
    const { total } = await consulta
      .select((o) => o.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    return Number(total);
  }

  async escritoPor(trx: Transaccion, usuarioId: string) {
    const { rows } = await sql<{
      codigo: string | null;
      asunto: string;
      tipo: string;
      texto: string;
      fecha: Date;
    }>`
      select s.codigo, s.asunto, 'solicitud ' || s.estado as tipo, '' as texto,
             s.fecha_creacion as fecha
      from solicitud s where s.solicitante_id = ${usuarioId}
      union all
      select s.codigo, s.asunto, 'comentario' as tipo, e.comentario as texto, e.fecha
      from solicitud_evento e join solicitud s on s.id = e.solicitud_id
      where e.usuario_id = ${usuarioId} and e.comentario is not null
      order by fecha`.execute(trx);
    return rows;
  }

  async hayImportes(trx: Transaccion): Promise<boolean> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('solicitud')
      .select('id')
      .where('con_importes', '=', true)
      .limit(1)
      .executeTakeFirst();
    return fila !== undefined;
  }
}
