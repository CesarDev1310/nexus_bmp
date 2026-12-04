import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Transaccion } from './base-de-datos';
import { ErrorValidacion } from './errores';

export interface Reintento {
  empresaId: string;
  usuarioId: string;
  /** Cabecera `Idempotency-Key`; sin ella la operación se ejecuta sin más. */
  clave: string | undefined;
  /** Distingue la operación y todo lo que la petición pide. */
  contenido: unknown;
  ahora: Date;
}

/**
 * Sección 2.2: repetir la petición no duplica y devuelve la misma respuesta; la misma clave con
 * otro contenido se rechaza. La reserva va en la transacción de la operación, así una repetición
 * simultánea espera a que la primera termine.
 */
export async function idempotente<T>(
  trx: Transaccion,
  { empresaId, usuarioId, clave, contenido, ahora }: Reintento,
  operacion: () => Promise<T>,
): Promise<T> {
  if (clave === undefined) return operacion();
  if (clave.length === 0 || clave.length > 100) {
    throw new ErrorValidacion('Idempotency-Key no válida.', 'Idempotency-Key');
  }
  const huella = createHash('sha256').update(JSON.stringify(contenido)).digest('hex');

  const reserva = await sql<{ clave: string }>`
    insert into idempotencia (empresa_id, usuario_id, clave, huella, fecha)
    values (${empresaId}, ${usuarioId}, ${clave}, ${huella}, ${ahora})
    on conflict do nothing
    returning clave`.execute(trx);

  if (reserva.rows.length === 0) {
    const { rows } = await sql<{ huella: string; respuesta: { valor: T } }>`
      select huella, respuesta from idempotencia
      where usuario_id = ${usuarioId} and clave = ${clave}`.execute(trx);
    if (rows[0].huella !== huella) {
      throw new ErrorValidacion('Esa clave ya se usó con otra petición.', 'Idempotency-Key');
    }
    return rows[0].respuesta.valor;
  }

  const valor = await operacion();
  await sql`
    update idempotencia set respuesta = ${JSON.stringify({ valor })}::jsonb
    where usuario_id = ${usuarioId} and clave = ${clave}`.execute(trx);
  return valor;
}
