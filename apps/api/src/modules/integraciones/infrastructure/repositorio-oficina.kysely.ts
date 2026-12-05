import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type Autorizacion,
  type Conexion,
  type EventoExterno,
  RepositorioOficina,
} from '../application/repositorio-oficina';

@Injectable()
export class RepositorioOficinaKysely extends RepositorioOficina {
  async conexion(trx: Transaccion, bloquear = false): Promise<Conexion | null> {
    const { rows } = await sql<Conexion>`
      select proveedor, cuenta, tokens, calendario, correo,
        fecha_conexion as "fechaConexion", ultimo_error as "ultimoError"
      from conexion_oficina ${bloquear ? sql`for no key update` : sql``}`.execute(trx);
    return rows[0] ?? null;
  }

  async conectar(trx: Transaccion, empresaId: string, c: Conexion, actorId: string): Promise<void> {
    await sql`
      insert into conexion_oficina (empresa_id, proveedor, cuenta, tokens, calendario, correo,
        conectada_por, fecha_conexion)
      values (${empresaId}, ${c.proveedor}, ${c.cuenta}, ${c.tokens}, ${c.calendario},
        ${c.correo}, ${actorId}, ${c.fechaConexion})`.execute(trx);
  }

  async guardarTokens(trx: Transaccion, tokens: Buffer): Promise<void> {
    await sql`update conexion_oficina set tokens = ${tokens}`.execute(trx);
  }

  async anotarError(trx: Transaccion, error: string | null): Promise<void> {
    await sql`update conexion_oficina set ultimo_error = ${error}`.execute(trx);
  }

  async desconectar(trx: Transaccion): Promise<void> {
    await sql`delete from conexion_oficina`.execute(trx);
    await sql`delete from evento_calendario`.execute(trx);
  }

  async guardarAutorizacion(
    trx: Transaccion,
    empresaId: string,
    estado: string,
    a: Autorizacion,
  ): Promise<void> {
    // Las que quedaron sin terminar se limpian al empezar otra.
    await sql`delete from autorizacion_oficina where usuario_id = ${a.usuarioId}`.execute(trx);
    await sql`
      insert into autorizacion_oficina (empresa_id, estado, proveedor, verificador, calendario,
        correo, usuario_id, vence)
      values (${empresaId}, ${estado}, ${a.proveedor}, ${a.verificador}, ${a.calendario},
        ${a.correo}, ${a.usuarioId}, ${a.vence})`.execute(trx);
  }

  async consumirAutorizacion(trx: Transaccion, estado: string): Promise<Autorizacion | null> {
    const { rows } = await sql<Autorizacion>`
      delete from autorizacion_oficina where estado = ${estado}
      returning proveedor, verificador, calendario, correo, usuario_id as "usuarioId", vence
    `.execute(trx);
    return rows[0] ?? null;
  }

  async eventos(trx: Transaccion): Promise<EventoExterno[]> {
    const { rows } = await sql<EventoExterno>`
      select clave, externo_id as "externoId", huella from evento_calendario
      order by clave`.execute(trx);
    return rows;
  }

  async guardarEvento(trx: Transaccion, empresaId: string, e: EventoExterno): Promise<void> {
    await sql`
      insert into evento_calendario (empresa_id, clave, externo_id, huella)
      values (${empresaId}, ${e.clave}, ${e.externoId}, ${e.huella})
      on conflict (empresa_id, clave)
      do update set externo_id = excluded.externo_id, huella = excluded.huella`.execute(trx);
  }

  async quitarEvento(trx: Transaccion, clave: string): Promise<void> {
    await sql`delete from evento_calendario where clave = ${clave}`.execute(trx);
  }
}
