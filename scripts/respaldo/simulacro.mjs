// Prueba de restauración (HU-074 CA3, TC-031 a TC-033). Trabaja sobre una base aparte y un
// contenedor aislado; los datos de la aplicación no se modifican.
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { descifrar } from './cifrado.mjs';
import { respaldar } from './crear.mjs';
import { configuracion, ejecutar, horaDb, psql } from './entorno.mjs';
import { clienteAlmacen, restaurarArchivos } from './restaurar-archivos.mjs';
import { restaurar, retirar } from './restaurar.mjs';

const BASE = 'simulacro_respaldo';
const NOMBRE = 'nexus-simulacro';
const espera = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const comprobar = (condicion, mensaje) => {
  if (!condicion) throw new Error(mensaje);
  console.log(`ok  ${mensaje}`);
};

const opciones = configuracion();
const inicioTotal = Date.now();

const cliente = clienteAlmacen();
const Bucket = process.env.S3_BUCKET || 'nexus';
const Key = `simulacro/${randomUUID()}.txt`;
const CONTENEDOR_RESTAURADO = 'nexus-simulacro-archivos';
const contenido = `archivo de prueba ${randomUUID()}`;

try {
  // El contenedor de archivos lo crea la aplicación al arrancar; puede no haber arrancado aún.
  await cliente.send(new CreateBucketCommand({ Bucket })).catch((error) => {
    if (!/AlreadyOwnedByYou|AlreadyExists/.test(error.name)) throw error;
  });
  await psql(`DROP DATABASE IF EXISTS ${BASE};`, 'postgres');
  await psql(`CREATE DATABASE ${BASE};`, 'postgres');
  await psql('CREATE TABLE marca (nombre text, escrita timestamptz DEFAULT now());', BASE);
  // Activa el archivado antes de la copia base.
  await respaldar();
  await respaldar({ forzarBase: true });

  await psql(`INSERT INTO marca (nombre) VALUES ('primera');`, BASE);
  await cliente.send(new PutObjectCommand({ Bucket, Key, Body: contenido }));
  await psql(`INSERT INTO marca (nombre) VALUES ('segunda');`, BASE);
  await espera(2000);
  const punto = await horaDb(BASE);
  await espera(2000);
  await psql(`INSERT INTO marca (nombre) VALUES ('posterior al punto');`, BASE);
  await respaldar();

  const inicio = Date.now();
  await restaurar({ hasta: punto, nombre: NOMBRE });
  const restauracionSeg = Math.round((Date.now() - inicio) / 1000);
  const recuperadas = (
    await ejecutar('docker', [
      'exec',
      NOMBRE,
      'psql',
      '-U',
      'postgres',
      '-d',
      BASE,
      '-qtAc',
      'SELECT nombre FROM marca ORDER BY escrita',
    ])
  )
    .trim()
    .split('\n');
  comprobar(
    JSON.stringify(recuperadas) === JSON.stringify(['primera', 'segunda']),
    `TC-031 recupera lo anterior al punto y nada posterior (${recuperadas.join(', ')})`,
  );
  comprobar(restauracionSeg <= 4 * 3600, `TC-031 restauración en ${restauracionSeg} s (RTO 4 h)`);

  const copia = join(opciones.destino, 'archivos', `${Key}.enc`);
  const trozos = [];
  for await (const trozo of await descifrar(copia, opciones.clave)) trozos.push(trozo);
  const huella = (valor) => createHash('sha256').update(valor).digest('hex');
  comprobar(
    huella(Buffer.concat(trozos)) === huella(contenido),
    'TC-031 el archivo se recupera íntegro desde la copia cifrada',
  );

  comprobar(
    !(await readFile(copia)).includes(Buffer.from(contenido)),
    'TC-032 la copia está cifrada',
  );
  await restaurarArchivos({ contenedor: CONTENEDOR_RESTAURADO, prefijo: Key });
  const devuelto = await cliente.send(new GetObjectCommand({ Bucket: CONTENEDOR_RESTAURADO, Key }));
  comprobar(
    (await devuelto.Body.transformToString()) === contenido,
    'TC-031 el archivo vuelve a un almacén vacío con el mismo contenido',
  );
  await rm(copia);

  // TC-033: un destino en el que no se puede escribir.
  const obstaculo = join(opciones.destino, `no-es-carpeta-${randomUUID()}`);
  await writeFile(obstaculo, 'x');
  const antes = Number(
    await psql(
      `SELECT count(*) FROM operacion.alerta WHERE tipo = 'respaldo';`,
      opciones.baseDeDatos,
    ),
  );
  process.env.RESPALDO_DIR = obstaculo;
  const fallo = await ejecutar(process.execPath, ['scripts/respaldo/crear.mjs']).then(
    () => false,
    () => true,
  );
  process.env.RESPALDO_DIR = opciones.destino;
  await rm(obstaculo);
  const despues = Number(
    await psql(
      `SELECT count(*) FROM operacion.alerta WHERE tipo = 'respaldo';`,
      opciones.baseDeDatos,
    ),
  );
  comprobar(fallo && despues === antes + 1, 'TC-033 un respaldo fallido genera alerta');

  console.log(
    `Simulacro correcto en ${Math.round((Date.now() - inicioTotal) / 1000)} s ` +
      `(restauración: ${restauracionSeg} s).`,
  );
} finally {
  await retirar(NOMBRE);
  await cliente.send(new DeleteObjectCommand({ Bucket, Key })).catch(() => {});
  await cliente
    .send(new DeleteObjectCommand({ Bucket: CONTENEDOR_RESTAURADO, Key }))
    .then(() => cliente.send(new DeleteBucketCommand({ Bucket: CONTENEDOR_RESTAURADO })))
    .catch(() => {});
  await psql(`DROP DATABASE IF EXISTS ${BASE};`, 'postgres').catch(() => {});
}
