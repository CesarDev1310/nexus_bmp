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

/** Código de recuperación del segundo factor: 10 caracteres hexadecimales. */
export function nuevoCodigoRecuperacion(): string {
  const texto = randomBytes(5).toString('hex');
  return `${texto.slice(0, 5)}-${texto.slice(5)}`;
}

export function hashCodigo(codigo: string): Buffer {
  return hashToken(codigo.toLowerCase().replace(/[^0-9a-f]/g, ''));
}

export { cifrarSecreto, descifrarSecreto } from '../../../shared/cifrado';
