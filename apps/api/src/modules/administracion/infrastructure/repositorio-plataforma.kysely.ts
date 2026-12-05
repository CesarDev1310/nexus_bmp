import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type AvisoPlataforma,
  type CambiosPaquete,
  type Paquete,
  RepositorioPaquetes,
  RepositorioSuscripciones,
  type Suscripcion,
} from '../application/repositorio-plataforma';

@Injectable()
export class RepositorioSuscripcionesKysely extends RepositorioSuscripciones {
  async porRevisar(trx: Transaccion, finHasta: string): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select distinct empresa_id as id from suscripcion
      where situacion is null and fin <= ${finHasta}`.execute(trx);
    return rows.map((r) => r.id);
  }

  async deEmpresa(trx: Transaccion): Promise<Suscripcion[]> {
    // Los días viajan como texto: convertidos a Date cambiarían con la zona del servidor.
    const { rows } = await sql<Suscripcion>`
      select id, plan, to_char(inicio, 'YYYY-MM-DD') as inicio,
             to_char(fin, 'YYYY-MM-DD') as fin, situacion, version
      from suscripcion
      where empresa_id = empresa_actual()
      order by fecha_creacion desc, id`.execute(trx);
    return rows;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    s: Suscripcion,
    actorId: string,
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      insert into suscripcion (id, empresa_id, plan, inicio, fin, creado_por)
      values (${s.id}, ${empresaId}, ${s.plan}, ${s.inicio}, ${s.fin}, ${actorId})
      on conflict (empresa_id) where situacion is distinct from 'Cancelada' do nothing`.execute(
      trx,
    );
    return numAffectedRows === 1n;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    cambios: Partial<Pick<Suscripcion, 'fin' | 'situacion'>>,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      update suscripcion
      set fin = coalesce(${cambios.fin ?? null}::date, fin),
          situacion = ${cambios.situacion ?? null},
          modificado_por = ${actorId}, fecha_modificacion = ${ahora}, version = version + 1
      where id = ${id} and version = ${version}`.execute(trx);
    return numAffectedRows === 1n;
  }

  async avisar(
    trx: Transaccion,
    usuarioId: string,
    aviso: { empresaId: string; titulo: string; clave: string; creada: Date },
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      insert into operacion.aviso_plataforma (usuario_id, empresa_id, titulo, clave_evento, creada)
      values (${usuarioId}, ${aviso.empresaId}, ${aviso.titulo}, ${aviso.clave}, ${aviso.creada})
      on conflict (usuario_id, clave_evento) do nothing`.execute(trx);
    return numAffectedRows === 1n;
  }

  async avisos(trx: Transaccion, usuarioId: string): Promise<AvisoPlataforma[]> {
    const { rows } = await sql<AvisoPlataforma>`
      select id, empresa_id as "empresaId", titulo, creada, leida_en as "leidaEn"
      from operacion.aviso_plataforma
      where usuario_id = ${usuarioId}
      order by creada desc, id
      limit 100`.execute(trx);
    return rows;
  }

  async marcarLeidos(trx: Transaccion, usuarioId: string, ahora: Date): Promise<void> {
    await sql`
      update operacion.aviso_plataforma set leida_en = ${ahora}
      where usuario_id = ${usuarioId} and leida_en is null`.execute(trx);
  }
}

const COLUMNAS_PAQUETE = sql.raw(`
  id, empresa_id as "empresaId", correo, telefono,
  solicitud_recibida_en as "solicitudRecibidaEn",
  llamada_confirmada_en as "llamadaConfirmadaEn",
  verificado_por as "verificadoPor", estado, intentos, clave_archivo as "claveArchivo",
  expira_en as "expiraEn", fecha_creacion as "fechaCreacion"`);

/** No se entregan: claves técnicas, enlaces y archivos temporales derivados de lo demás. */
const TABLAS_INTERNAS = [
  'idempotencia',
  'enlace_descarga',
  'enlace_documento',
  'exportacion',
  'paquete_datos',
];

@Injectable()
export class RepositorioPaquetesKysely extends RepositorioPaquetes {
  async conTrabajo(trx: Transaccion, ahora: Date): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      select distinct empresa_id as id from paquete_datos
      where estado = 'Pendiente' or (estado = 'Lista' and expira_en <= ${ahora})`.execute(trx);
    return rows.map((r) => r.id);
  }

  async insertar(trx: Transaccion, p: Paquete): Promise<void> {
    await sql`
      insert into paquete_datos (id, empresa_id, correo, telefono, solicitud_recibida_en,
        llamada_confirmada_en, verificado_por, estado, fecha_creacion)
      values (${p.id}, ${p.empresaId}, ${p.correo}, ${p.telefono}, ${p.solicitudRecibidaEn},
        ${p.llamadaConfirmadaEn}, ${p.verificadoPor}, ${p.estado}, ${p.fechaCreacion})`.execute(
      trx,
    );
  }

  async deEmpresa(trx: Transaccion, empresaId: string): Promise<Paquete[]> {
    const { rows } = await sql<Paquete>`
      select ${COLUMNAS_PAQUETE} from paquete_datos where empresa_id = ${empresaId}
      order by fecha_creacion desc, id`.execute(trx);
    return rows;
  }

  async actualizar(trx: Transaccion, id: string, c: CambiosPaquete): Promise<void> {
    const partes = [sql`reservada_hasta = null`];
    if (c.estado !== undefined) partes.push(sql`estado = ${c.estado}`);
    if (c.intentos !== undefined) partes.push(sql`intentos = ${c.intentos}`);
    if (c.claveArchivo !== undefined) partes.push(sql`clave_archivo = ${c.claveArchivo}`);
    if (c.tokenHash !== undefined) partes.push(sql`token_hash = ${c.tokenHash}`);
    if (c.expiraEn !== undefined) partes.push(sql`expira_en = ${c.expiraEn}`);
    await sql`update paquete_datos set ${sql.join(partes)} where id = ${id}`.execute(trx);
  }

  async reclamar(trx: Transaccion, ahora: Date, reservaHasta: Date): Promise<Paquete | null> {
    const { rows } = await sql<Paquete>`
      update paquete_datos set reservada_hasta = ${reservaHasta}
      where id in (
        select id from paquete_datos
        where estado = 'Pendiente' and empresa_id = empresa_actual()
          and (reservada_hasta is null or reservada_hasta <= ${ahora})
        order by fecha_creacion limit 1 for update skip locked)
      returning ${COLUMNAS_PAQUETE}`.execute(trx);
    return rows[0] ?? null;
  }

  async vencidos(trx: Transaccion, ahora: Date): Promise<Paquete[]> {
    const { rows } = await sql<Paquete>`
      select ${COLUMNAS_PAQUETE} from paquete_datos
      where estado = 'Lista' and expira_en <= ${ahora} and empresa_id = empresa_actual()`.execute(
      trx,
    );
    return rows;
  }

  async porToken(trx: Transaccion, tokenHash: Buffer): Promise<Paquete | null> {
    const { rows } = await sql<Paquete>`
      select ${COLUMNAS_PAQUETE} from paquete_datos where token_hash = ${tokenHash}`.execute(trx);
    return rows[0] ?? null;
  }

  async volcar(
    trx: Transaccion,
    conInternas = false,
  ): Promise<Map<string, Record<string, unknown>[]>> {
    // Se descubre del catálogo: una tabla nueva entra en el paquete sin tocar este código.
    const { rows } = await sql<{ tabla: string }>`
      select table_name as tabla from information_schema.columns
      where table_schema = 'public' and column_name = 'empresa_id'
      order by table_name`.execute(trx);
    const datos = new Map<string, Record<string, unknown>[]>();
    const filas = async (consulta: ReturnType<typeof sql<{ fila: Record<string, unknown> }>>) =>
      (await consulta.execute(trx)).rows.map((r) => r.fila);
    datos.set(
      'empresa',
      await filas(sql`select to_jsonb(t) as fila from empresa t where id = empresa_actual()`),
    );
    for (const { tabla } of rows) {
      if (!conInternas && TABLAS_INTERNAS.includes(tabla)) continue;
      datos.set(
        tabla,
        await filas(
          sql`select to_jsonb(t) as fila from ${sql.table(tabla)} t
              where empresa_id = empresa_actual()`,
        ),
      );
    }
    return datos;
  }

  async retencion(trx: Transaccion): Promise<number> {
    const { rows } = await sql<{ anios: number }>`
      select anios from operacion.politica_retencion`.execute(trx);
    return rows[0].anios;
  }

  async fijarRetencion(trx: Transaccion, anios: number, actorId: string): Promise<void> {
    await sql`
      update operacion.politica_retencion
      set anios = ${anios}, modificado_por = ${actorId}`.execute(trx);
  }

  async depurar(trx: Transaccion, ahora: Date): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select depurar_empresa(${ahora}) as ok`.execute(trx);
    return rows[0].ok;
  }
}
