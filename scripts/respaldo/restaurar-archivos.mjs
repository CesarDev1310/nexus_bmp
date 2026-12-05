// Devuelve al almacén los archivos respaldados (HU-074 CA1). No sobrescribe lo que ya existe.
// Uso: npm run restaurar:archivos -- --contenedor nexus-restaurado [--prefijo empresa/]
import { readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CreateBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { descifrar } from './cifrado.mjs';
import { configuracion } from './entorno.mjs';

export function clienteAlmacen() {
  return new S3Client({
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:57070',
    region: process.env.S3_REGION || 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? '',
      secretAccessKey: process.env.S3_SECRET_KEY ?? '',
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

export async function restaurarArchivos({ contenedor, prefijo = '' }) {
  const { clave, destino } = configuracion();
  const raiz = join(destino, 'archivos');
  const cliente = clienteAlmacen();
  await cliente.send(new CreateBucketCommand({ Bucket: contenedor })).catch((error) => {
    if (!/AlreadyOwnedByYou|AlreadyExists/.test(error.name)) throw error;
  });

  let restaurados = 0;
  let existentes = 0;
  const copias = await readdir(raiz, { recursive: true });
  for (const relativa of copias.filter((n) => n.endsWith('.enc'))) {
    const Key = relativa.slice(0, -'.enc'.length).split(sep).join('/');
    if (!Key.startsWith(prefijo)) continue;
    const yaEsta = await cliente
      .send(new HeadObjectCommand({ Bucket: contenedor, Key }))
      .then(() => true)
      .catch((error) => {
        if (error.$metadata?.httpStatusCode === 404) return false;
        throw error;
      });
    if (yaEsta) {
      existentes += 1;
      continue;
    }
    // Los adjuntos pesan como máximo 10 MB: caben en memoria.
    const trozos = [];
    for await (const trozo of await descifrar(join(raiz, relativa), clave)) trozos.push(trozo);
    await cliente.send(
      new PutObjectCommand({ Bucket: contenedor, Key, Body: Buffer.concat(trozos) }),
    );
    restaurados += 1;
  }
  return { restaurados, existentes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opcion = (nombre) => {
    const indice = process.argv.indexOf(`--${nombre}`);
    return indice === -1 ? undefined : process.argv[indice + 1];
  };
  const contenedor = opcion('contenedor');
  if (!contenedor) throw new Error('Indique --contenedor (el destino de la restauración).');
  console.log(JSON.stringify(await restaurarArchivos({ contenedor, prefijo: opcion('prefijo') })));
}
