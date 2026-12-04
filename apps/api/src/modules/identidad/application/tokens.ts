import { createHash, randomBytes } from 'node:crypto';

/** Tokens opacos: en la base solo se guarda su hash. */
export function nuevoToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

/** Clave de límite de peticiones sin guardar correos ni IP en claro. */
export function claveLimite(tipo: string, ...valores: string[]): string {
  return `${tipo}:${createHash('sha256').update(JSON.stringify(valores)).digest('hex')}`;
}
