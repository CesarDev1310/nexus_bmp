// Cifrado AES-256-GCM de los respaldos (HU-074 CA2). Formato: marca, IV, datos, etiqueta.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, rename, rm, stat } from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';

const MARCA = Buffer.from('NXB1');
const CABECERA = MARCA.length + 12;
const ETIQUETA = 16;

/** Comprime y cifra `origen` en `destino`; el archivo aparece solo si terminó completo. */
export async function cifrar(origen, destino, clave) {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  const temporal = `${destino}.parcial`;
  const salida = createWriteStream(temporal, { mode: 0o600 });
  try {
    salida.write(Buffer.concat([MARCA, iv]));
    await pipeline(origen, createGzip(), cifrador, salida, { end: false });
    await new Promise((resolver, rechazar) => {
      salida.once('error', rechazar);
      salida.end(cifrador.getAuthTag(), resolver);
    });
    await rename(temporal, destino);
  } catch (error) {
    salida.destroy();
    await rm(temporal, { force: true });
    throw error;
  }
}

/**
 * Devuelve el contenido en claro. Un archivo alterado o una clave equivocada terminan en error
 * al final del flujo: no se debe dar por bueno nada hasta que acabe.
 */
export async function descifrar(archivo, clave) {
  const { size } = await stat(archivo);
  if (size < CABECERA + ETIQUETA) throw new Error(`Respaldo incompleto: ${archivo}`);

  const cabecera = Buffer.alloc(CABECERA);
  const etiqueta = Buffer.alloc(ETIQUETA);
  const manejador = await open(archivo, 'r');
  try {
    await manejador.read(cabecera, 0, CABECERA, 0);
    await manejador.read(etiqueta, 0, ETIQUETA, size - ETIQUETA);
  } finally {
    await manejador.close();
  }
  if (!cabecera.subarray(0, MARCA.length).equals(MARCA)) {
    throw new Error(`No es un respaldo de NEXUS: ${archivo}`);
  }

  const descifrador = createDecipheriv('aes-256-gcm', clave, cabecera.subarray(MARCA.length));
  descifrador.setAuthTag(etiqueta);
  const salida = new PassThrough();
  const cuerpo =
    size === CABECERA + ETIQUETA
      ? new PassThrough().end()
      : createReadStream(archivo, { start: CABECERA, end: size - ETIQUETA - 1 });
  pipeline(cuerpo, descifrador, createGunzip(), salida).catch((error) => salida.destroy(error));
  return salida;
}
