import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type CorreoNuevo,
  type CorreoPendiente,
  RepositorioCorreo,
  type ResumenCola,
} from '../application/puertos';

@Injectable()
export class RepositorioCorreoKysely extends RepositorioCorreo {
  async encolar(trx: Transaccion, correo: CorreoNuevo, ahora: Date): Promise<void> {
    await sql`
      insert into cola.correo (clave_evento, empresa_id, destinatario, asunto, cuerpo, operativo,
                               proximo_intento, creado_en)
      values (${correo.claveEvento}, ${correo.empresaId}, ${correo.destinatario},
              ${correo.asunto}, ${correo.texto}, ${correo.operativo}, ${ahora}, ${ahora})
      on conflict (clave_evento) do nothing`.execute(trx);
  }

  async reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<CorreoPendiente[]> {
    const { rows } = await sql<{
      id: string;
      empresa_id: string | null;
      destinatario: string;
      asunto: string;
      cuerpo: string;
      operativo: boolean;
      intentos: number;
    }>`
      update cola.correo c set proximo_intento = ${reservaHasta}
      where c.id in (
        select id from cola.correo
        where estado = 'Pendiente' and proximo_intento <= ${ahora}
        order by proximo_intento, creado_en
        limit ${limite}
        for update skip locked
      )
      returning c.id, c.empresa_id, c.destinatario, c.asunto, c.cuerpo, c.operativo, c.intentos
    `.execute(trx);
    return rows.map((fila) => ({
      id: fila.id,
      empresaId: fila.empresa_id,
      destinatario: fila.destinatario,
      asunto: fila.asunto,
      texto: fila.cuerpo,
      operativo: fila.operativo,
      intentos: fila.intentos,
    }));
  }

  /** El cuerpo puede llevar un enlace de un solo uso: se borra al enviarlo. */
  async marcarEnviado(trx: Transaccion, id: string, ahora: Date): Promise<void> {
    await sql`
      update cola.correo
      set estado = 'Enviado', intentos = intentos + 1, enviado_en = ${ahora}, cuerpo = null
      where id = ${id}`.execute(trx);
  }

  async marcarFallo(
    trx: Transaccion,
    id: string,
    intentos: number,
    proximo: Date | null,
    error: string,
  ): Promise<void> {
    await sql`
      update cola.correo
      set intentos = ${intentos},
          ultimo_error = ${error.slice(0, 100)},
          estado = ${proximo ? 'Pendiente' : 'Fallido'},
          proximo_intento = coalesce(${proximo}, proximo_intento),
          cuerpo = case when ${proximo === null} then null else cuerpo end
      where id = ${id}`.execute(trx);
  }

  async posponer(trx: Transaccion, id: string, proximo: Date): Promise<void> {
    await sql`update cola.correo set proximo_intento = ${proximo} where id = ${id}`.execute(trx);
  }

  async anonimizar(trx: Transaccion, destinatario: string): Promise<void> {
    await sql`
      update cola.correo
      set destinatario = 'anonimizado', cuerpo = null,
          estado = case when estado = 'Pendiente' then 'Omitido' else estado end
      where lower(destinatario) = lower(${destinatario})`.execute(trx);
  }

  async resumen(trx: Transaccion): Promise<ResumenCola> {
    const { rows } = await sql<{ pendientes: string; fallidos: string }>`
      select count(*) filter (where estado = 'Pendiente') as pendientes,
             count(*) filter (where estado = 'Fallido') as fallidos
      from cola.correo`.execute(trx);
    return { pendientes: Number(rows[0].pendientes), fallidos: Number(rows[0].fallidos) };
  }
}
