import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type CambiosDocumento,
  type Criterios,
  RepositorioDocumentos,
  type Visibilidad,
} from '../application/repositorio';
import {
  type AvisoDeVencimiento,
  type Documento,
  type EntidadTipo,
  MAXIMO_ANTICIPACION,
  type Vencimiento,
  type VersionDocumento,
} from '../domain/documento';

const DOCUMENTO = sql`d.id, d.nombre, d.categoria, d.etiquetas, d.entidad_tipo as "entidadTipo",
  d.entidad_id as "entidadId", d.area_id as "areaId", d.sensible, d.estado,
  d.creado_por as "creadoPor", d.fecha_creacion as "fechaCreacion", d.version,
  d.vence_el::text as "venceEl", d.anticipacion_dias as "anticipacionDias", d.responsables,
  d.avisado_anticipacion as "avisadoAnticipacion", d.avisado_vencido as "avisadoVencido"`;

const VERSION = sql`v.id, v.documento_id as "documentoId", v.numero,
  v.nombre_archivo as "nombreArchivo", v.tipo, v.tamano, v.clave, v.sha256, v.analisis,
  v.intentos, v.autor_id as "autorId", v.fecha_creacion as "fechaCreacion"`;

type Enlace = { versionId: string; usuarioId: string; expiraEn: Date };

@Injectable()
export class RepositorioDocumentosKysely extends RepositorioDocumentos {
  async insertar(trx: Transaccion, empresaId: string, d: Documento): Promise<void> {
    await sql`
      insert into documento (id, empresa_id, nombre, categoria, etiquetas, entidad_tipo,
        entidad_id, area_id, sensible, estado, creado_por, fecha_creacion, version)
      values (${d.id}, ${empresaId}, ${d.nombre}, ${d.categoria}, ${d.etiquetas}::text[],
        ${d.entidadTipo}, ${d.entidadId}, ${d.areaId}, ${d.sensible}, ${d.estado},
        ${d.creadoPor}, ${d.fechaCreacion}, ${d.version})`.execute(trx);
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Documento | null> {
    const { rows } = await sql<Documento>`
      select ${DOCUMENTO} from documento d where d.id = ${id}
      ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async actualizar(
    trx: Transaccion,
    documento: Documento,
    cambios: CambiosDocumento,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    const nuevo = { ...documento, ...cambios };
    await sql`
      update documento set nombre = ${nuevo.nombre}, categoria = ${nuevo.categoria},
        etiquetas = ${nuevo.etiquetas}::text[], sensible = ${nuevo.sensible},
        estado = ${nuevo.estado}, modificado_por = ${actorId}, fecha_modificacion = ${ahora},
        version = version + 1
      where id = ${documento.id}`.execute(trx);
  }

  async guardarVencimiento(
    trx: Transaccion,
    documento: Documento,
    v: Vencimiento,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    const renovado = documento.venceEl !== v.venceEl;
    await sql`
      update documento set vence_el = ${v.venceEl}, anticipacion_dias = ${v.anticipacionDias},
        responsables = ${v.responsables}::uuid[],
        avisado_anticipacion = avisado_anticipacion and not ${renovado}::boolean,
        avisado_vencido = avisado_vencido and not ${renovado}::boolean,
        modificado_por = ${actorId}, fecha_modificacion = ${ahora}, version = version + 1
      where id = ${documento.id}`.execute(trx);
  }

  async conVencimientoPendiente(trx: Transaccion, hasta: string): Promise<Documento[]> {
    const { rows } = await sql<Documento>`
      select ${DOCUMENTO} from documento d
      where d.estado = 'Activo' and not d.avisado_vencido
        and d.vence_el <= ${hasta}::date + ${MAXIMO_ANTICIPACION}::int
      order by d.vence_el, d.id`.execute(trx);
    return rows;
  }

  async avisados(trx: Transaccion): Promise<Documento[]> {
    const { rows } = await sql<Documento>`
      select ${DOCUMENTO} from documento d
      where d.estado = 'Activo' and d.avisado_anticipacion and d.vence_el is not null
      order by d.vence_el, d.id`.execute(trx);
    return rows;
  }

  async marcarAvisado(trx: Transaccion, id: string, aviso: AvisoDeVencimiento): Promise<void> {
    await sql`
      update documento set avisado_anticipacion = true,
        avisado_vencido = ${aviso === 'vencido'}
      where id = ${id}`.execute(trx);
  }

  async listar(
    trx: Transaccion,
    visibilidad: Visibilidad,
    criterios: Criterios,
    limite: number,
    desde: number,
  ): Promise<{ documentos: Documento[]; total: number }> {
    const condiciones = [sql`d.estado = 'Activo'`];
    if (!visibilidad.todaLaEmpresa) {
      condiciones.push(sql`(d.creado_por = ${visibilidad.usuarioId}
        or d.area_id = any(${visibilidad.areas}::uuid[]))`);
    }
    if (!visibilidad.sensibles) {
      condiciones.push(sql`(not d.sensible or d.creado_por = ${visibilidad.usuarioId})`);
    }
    if (criterios.buscar) {
      condiciones.push(sql`d.nombre ilike ${patronBusqueda(criterios.buscar)}`);
    }
    if (criterios.categoria) {
      condiciones.push(sql`lower(d.categoria) = lower(${criterios.categoria})`);
    }
    if (criterios.etiqueta) {
      condiciones.push(sql`lower(${criterios.etiqueta}) = any(d.etiquetas)`);
    }
    if (criterios.entidadTipo) condiciones.push(sql`d.entidad_tipo = ${criterios.entidadTipo}`);
    if (criterios.entidadId) condiciones.push(sql`d.entidad_id = ${criterios.entidadId}`);
    if (visibilidad.ocultos?.length) {
      condiciones.push(sql`d.entidad_id <> all(${visibilidad.ocultos}::uuid[])`);
    }
    const donde = sql`from documento d where ${sql.join(condiciones, sql` and `)}`;

    const cuenta = await sql<{ total: string }>`select count(*) as total ${donde}`.execute(trx);
    const { rows } = await sql<Documento>`
      select ${DOCUMENTO} ${donde}
      order by d.fecha_creacion desc, d.id limit ${limite} offset ${desde}`.execute(trx);
    return { documentos: rows, total: Number(cuenta.rows[0].total) };
  }

  async registrosAsociados(
    trx: Transaccion,
    visibilidad: Visibilidad,
    tipos: readonly EntidadTipo[],
  ): Promise<{ tipo: EntidadTipo; id: string }[]> {
    const alcance = visibilidad.todaLaEmpresa
      ? sql``
      : sql`and (creado_por = ${visibilidad.usuarioId}
          or area_id = any(${visibilidad.areas}::uuid[]))`;
    const { rows } = await sql<{ tipo: EntidadTipo; id: string }>`
      select distinct entidad_tipo as tipo, entidad_id as id from documento
      where estado = 'Activo' and entidad_tipo = any(${[...tipos]}::text[]) ${alcance}`.execute(
      trx,
    );
    return rows;
  }

  async contarDeEntidad(trx: Transaccion, tipo: EntidadTipo, id: string): Promise<number> {
    const { rows } = await sql<{ total: string }>`
      select count(*) as total from documento
      where entidad_tipo = ${tipo} and entidad_id = ${id} and estado = 'Activo'`.execute(trx);
    return Number(rows[0].total);
  }

  async bytes(trx: Transaccion): Promise<number> {
    const { rows } = await sql<{ total: string }>`
      select coalesce(sum(tamano), 0) as total from documento_version`.execute(trx);
    return Number(rows[0].total);
  }

  async insertarVersion(trx: Transaccion, empresaId: string, v: VersionDocumento): Promise<void> {
    await sql`
      insert into documento_version (id, empresa_id, documento_id, numero, nombre_archivo, tipo,
        tamano, clave, sha256, analisis, intentos, proximo_analisis, autor_id, fecha_creacion)
      values (${v.id}, ${empresaId}, ${v.documentoId}, ${v.numero}, ${v.nombreArchivo},
        ${v.tipo}, ${v.tamano}, ${v.clave}, ${v.sha256}, ${v.analisis}, ${v.intentos},
        ${v.fechaCreacion}, ${v.autorId}, ${v.fechaCreacion})`.execute(trx);
  }

  async versiones(trx: Transaccion, documentoIds: string[]): Promise<VersionDocumento[]> {
    const { rows } = await sql<VersionDocumento>`
      select ${VERSION} from documento_version v
      where v.documento_id = any(${documentoIds}::uuid[]) order by v.numero desc`.execute(trx);
    return rows;
  }

  async version(trx: Transaccion, id: string): Promise<VersionDocumento | null> {
    const { rows } = await sql<VersionDocumento>`
      select ${VERSION} from documento_version v where v.id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async guardarEnlace(
    trx: Transaccion,
    empresaId: string,
    hash: Buffer,
    enlace: Enlace,
  ): Promise<void> {
    await sql`
      insert into enlace_documento (hash, empresa_id, version_id, usuario_id, expira_en)
      values (${hash}, ${empresaId}, ${enlace.versionId}, ${enlace.usuarioId},
        ${enlace.expiraEn})`.execute(trx);
  }

  async enlace(trx: Transaccion, hash: Buffer): Promise<Enlace | null> {
    const { rows } = await sql<Enlace>`
      select version_id as "versionId", usuario_id as "usuarioId", expira_en as "expiraEn"
      from enlace_documento where hash = ${hash}`.execute(trx);
    return rows[0] ?? null;
  }

  async empresasConPendientes(trx: Transaccion, ahora: Date): Promise<string[]> {
    const { rows } = await sql<{ empresa_id: string }>`
      select distinct empresa_id from documento_version
      where analisis = 'Pendiente' and proximo_analisis <= ${ahora}`.execute(trx);
    return rows.map((f) => f.empresa_id);
  }

  async reclamarPendientes(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<VersionDocumento[]> {
    const { rows } = await sql<VersionDocumento>`
      update documento_version v set proximo_analisis = ${reservaHasta}
      where v.id in (
        select id from documento_version
        where analisis = 'Pendiente' and proximo_analisis <= ${ahora}
        order by proximo_analisis limit ${limite} for update skip locked
      )
      returning ${VERSION}`.execute(trx);
    return rows;
  }

  async analizado(
    trx: Transaccion,
    id: string,
    cambios: { analisis?: 'Limpio' | 'Infectado'; intentos?: number; proximoAnalisis?: Date },
  ): Promise<void> {
    await sql`
      update documento_version set
        analisis = coalesce(${cambios.analisis ?? null}, analisis),
        intentos = coalesce(${cambios.intentos ?? null}::integer, intentos),
        proximo_analisis =
          coalesce(${cambios.proximoAnalisis ?? null}::timestamptz, proximo_analisis)
      where id = ${id}`.execute(trx);
  }
}
