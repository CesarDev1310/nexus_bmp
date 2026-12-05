import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Lo que hay que volver a leer se cifra (AES-256-GCM) en vez de hashearse. */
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
