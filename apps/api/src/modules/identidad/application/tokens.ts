import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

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

/** Los secretos TOTP deben poder leerse, así que se cifran (AES-256-GCM) en vez de hashearse. */
export function cifrarSecreto(secreto: Buffer, clave: Buffer): Buffer {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  const datos = Buffer.concat([cifrador.update(secreto), cifrador.final()]);
  return Buffer.concat([iv, cifrador.getAuthTag(), datos]);
}

export function descifrarSecreto(cifrado: Buffer, clave: Buffer): Buffer {
  const descifrador = createDecipheriv('aes-256-gcm', clave, cifrado.subarray(0, 12));
  descifrador.setAuthTag(cifrado.subarray(12, 28));
  return Buffer.concat([descifrador.update(cifrado.subarray(28)), descifrador.final()]);
}
