import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { type ConsultaPaginada, desplazamiento } from '../../../shared/paginacion';
import {
  type Anomalia,
  type FiltroAnomalias,
  type FiltroInteracciones,
  type Interaccion,
  RepositorioIA,
} from '../application/repositorio-ia';

const COLUMNAS_INTERACCION = sql.raw(`
  id, usuario_id as "usuarioId", fecha, tipo, consulta, respuesta, fuentes, resultado,
  proveedor, modelo, tokens_entrada as "tokensEntrada", tokens_salida as "tokensSalida"`);

const COLUMNAS_ANOMALIA = sql.raw(`
  id, regla, modulo, entidad_tipo as "entidadTipo", entidad_id as "entidadId", titulo, criterio,
  valor::float8 as valor, referencia::float8 as referencia, moneda, enlace, detectada, estado,
  revisada_por as "revisadaPor", revisada_en as "revisadaEn", nota, version`);

@Injectable()
export class RepositorioIAKysely extends RepositorioIA {
  async configuracion(
    trx: Transaccion,
  ): Promise<{ habilitado: boolean; ultimoAnalisis: Date | null }> {
    const { rows } = await sql<{ habilitado: boolean; ultimoAnalisis: Date | null }>`
      select habilitado, ultimo_analisis as "ultimoAnalisis" from ia_configuracion`.execute(trx);
    return rows[0] ?? { habilitado: false, ultimoAnalisis: null };
  }

  async guardarConfiguracion(
    trx: Transaccion,
    empresaId: string,
    habilitado: boolean,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await sql`
      insert into ia_configuracion (empresa_id, habilitado, modificado_por, fecha_modificacion)
      values (${empresaId}, ${habilitado}, ${actorId}, ${ahora})
      on conflict (empresa_id) do update
      set habilitado = excluded.habilitado, modificado_por = excluded.modificado_por,
          fecha_modificacion = excluded.fecha_modificacion`.execute(trx);
  }

  async marcarAnalisis(trx: Transaccion, empresaId: string, ahora: Date): Promise<void> {
    await sql`
      update ia_configuracion set ultimo_analisis = ${ahora}
      where empresa_id = ${empresaId}`.execute(trx);
  }

  async insertarInteraccion(
    trx: Transaccion,
    empresaId: string,
    i: Interaccion & { correlacionId: string },
  ): Promise<void> {
    await sql`
      insert into interaccion_ia (id, empresa_id, usuario_id, fecha, tipo, consulta, respuesta,
        fuentes, resultado, proveedor, modelo, tokens_entrada, tokens_salida, correlacion_id)
      values (${i.id}, ${empresaId}, ${i.usuarioId}, ${i.fecha}, ${i.tipo}, ${i.consulta},
        ${i.respuesta}, ${JSON.stringify(i.fuentes)}::jsonb, ${i.resultado}, ${i.proveedor},
        ${i.modelo}, ${i.tokensEntrada}, ${i.tokensSalida}, ${i.correlacionId})`.execute(trx);
  }

  async usoDesde(trx: Transaccion, usuarioId: string, desde: Date): Promise<number> {
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from interaccion_ia
      where usuario_id = ${usuarioId} and fecha > ${desde} and resultado <> 'rechazada'`.execute(
      trx,
    );
    return rows[0].n;
  }

  async listarInteracciones(
    trx: Transaccion,
    f: FiltroInteracciones,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Interaccion[]; total: number }> {
    const donde = sql`
      (${f.usuarioId ?? null}::uuid is null or usuario_id = ${f.usuarioId ?? null}::uuid)
      and (${f.tipo ?? null}::text is null or tipo = ${f.tipo ?? null})
      and (${f.resultado ?? null}::text is null or resultado = ${f.resultado ?? null})
      and (${f.desde ?? null}::timestamptz is null or fecha >= ${f.desde ?? null}::timestamptz)
      and (${f.hasta ?? null}::timestamptz is null or fecha < ${f.hasta ?? null}::timestamptz)`;
    const { rows } = await sql<Interaccion>`
      select ${COLUMNAS_INTERACCION} from interaccion_ia where ${donde}
      order by fecha desc, id limit ${consulta.tamano} offset ${desplazamiento(consulta)}`.execute(
      trx,
    );
    const total = await sql<{ n: number }>`
      select count(*)::int as n from interaccion_ia where ${donde}`.execute(trx);
    return { elementos: rows, total: total.rows[0].n };
  }

  async buscarInteraccion(trx: Transaccion, id: string): Promise<Interaccion | null> {
    const { rows } = await sql<Interaccion>`
      select ${COLUMNAS_INTERACCION} from interaccion_ia where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async interaccionesDe(
    trx: Transaccion,
    usuarioId: string,
    limite: number,
  ): Promise<Interaccion[]> {
    const { rows } = await sql<Interaccion>`
      select ${COLUMNAS_INTERACCION} from interaccion_ia where usuario_id = ${usuarioId}
      order by fecha desc, id limit ${limite}`.execute(trx);
    return rows;
  }

  async insertarAnomalias(
    trx: Transaccion,
    empresaId: string,
    anomalias: Parameters<RepositorioIA['insertarAnomalias']>[2],
  ): Promise<string[]> {
    const nuevas: string[] = [];
    for (const a of anomalias) {
      const { rows } = await sql<{ id: string }>`
        insert into anomalia (id, empresa_id, regla, modulo, entidad_tipo, entidad_id, titulo,
          criterio, valor, referencia, moneda, enlace, detectada)
        values (${a.id}, ${empresaId}, ${a.regla}, ${a.modulo}, ${a.entidadTipo}, ${a.entidadId},
          ${a.titulo}, ${a.criterio}, ${a.valor}, ${a.referencia}, ${a.moneda}, ${a.enlace},
          ${a.detectada})
        on conflict (empresa_id, regla, entidad_id) do nothing
        returning id`.execute(trx);
      if (rows.length > 0) nuevas.push(rows[0].id);
    }
    return nuevas;
  }

  async listarAnomalias(
    trx: Transaccion,
    f: FiltroAnomalias,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Anomalia[]; total: number }> {
    if (f.modulos.length === 0) return { elementos: [], total: 0 };
    const donde = sql`
      modulo = any(${f.modulos}::text[])
      and (${f.estado ?? null}::text is null or estado = ${f.estado ?? null})`;
    const { rows } = await sql<Anomalia>`
      select ${COLUMNAS_ANOMALIA} from anomalia where ${donde}
      order by (estado = 'pendiente') desc, detectada desc, id
      limit ${consulta.tamano} offset ${desplazamiento(consulta)}`.execute(trx);
    const total = await sql<{ n: number }>`
      select count(*)::int as n from anomalia where ${donde}`.execute(trx);
    return { elementos: rows, total: total.rows[0].n };
  }

  async buscarAnomalia(trx: Transaccion, id: string): Promise<Anomalia | null> {
    const { rows } = await sql<Anomalia>`
      select ${COLUMNAS_ANOMALIA} from anomalia where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async revisarAnomalia(
    trx: Transaccion,
    id: string,
    version: number,
    r: { estado: 'confirmada' | 'descartada'; nota: string | null; usuarioId: string; ahora: Date },
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      update anomalia
      set estado = ${r.estado}, nota = ${r.nota}, revisada_por = ${r.usuarioId},
          revisada_en = ${r.ahora}, version = version + 1
      where id = ${id} and version = ${version} and estado = 'pendiente'`.execute(trx);
    return numAffectedRows === 1n;
  }

  async contarPendientes(trx: Transaccion, modulos: string[]): Promise<number> {
    if (modulos.length === 0) return 0;
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from anomalia
      where estado = 'pendiente' and modulo = any(${modulos}::text[])`.execute(trx);
    return rows[0].n;
  }
}
