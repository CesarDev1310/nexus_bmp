/**
 * Segundo factor de las cuentas sembradas (solo desarrollo y demostración). Todas comparten un
 * secreto fijo, para que quien presenta pueda entrar sin enrolar un teléfono por cuenta. La
 * semilla se niega a correr en producción, así que este secreto nunca llega a una cuenta real.
 */
import { createHash } from 'node:crypto';
import type { Client } from 'pg';
import { cifrarSecreto } from '../src/shared/cifrado';
import { base32, codigoTotp, pasoDe } from '../src/modules/identidad/domain/totp';

export const SECRETO_DEMO = createHash('sha1').update('nexus-demostracion').digest();

export const SECRETO_DEMO_BASE32 = base32(SECRETO_DEMO);

export function codigoDemo(instante = new Date()): string {
  return codigoTotp(SECRETO_DEMO, pasoDe(instante));
}

/** Activa el factor en las cuentas que lo exigen y aún no lo tienen. */
export async function activarFactoresDemo(db: Client, clave: Buffer): Promise<void> {
  await db.query(
    `INSERT INTO identidad.factor_mfa (usuario_id, secreto_cifrado, creado_en, activado_en)
     SELECT c.usuario_id, $1, now(), now() FROM identidad.cuenta c
     WHERE c.mfa_obligatorio AND c.estado = 'Activo'
     ON CONFLICT (usuario_id) DO NOTHING`,
    [cifrarSecreto(SECRETO_DEMO, clave)],
  );
}
