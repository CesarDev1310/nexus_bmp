// Respaldo cifrado (HU-074): WAL archivado, copia base diaria y archivos nuevos.
// Prográmelo cada 15 minutos para cumplir el RPO de 1 h. `--base` fuerza una copia base.
import { appendFileSync, mkdirSync } from 'node:fs';
import { cp, mkdir, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { cifrar } from './cifrado.mjs';
import { configuracion, ejecutar, enDb, horaDb, lanzar, psql, RAIZ } from './entorno.mjs';
import { fechaDe, marca, vencidos } from './retencion.mjs';

const SPOOL = '/var/lib/postgresql/data/wal_archivo';
const UN_DIA_MS = 24 * 60 * 60 * 1000;

const listar = async (carpeta) => readdir(carpeta).catch(() => []);

async function respaldarWal({ clave, destino, baseDeDatos }) {
  await ejecutar('docker', enDb('sh', '-c', `mkdir -p ${SPOOL} && chown postgres ${SPOOL}`));
  // Cierra el segmento en curso para que lo escrito hasta ahora quede archivado.
  await psql('SELECT pg_switch_wal();', baseDeDatos);
  await esperarArchivado(baseDeDatos);

  const carpeta = join(destino, 'wal');
  await mkdir(carpeta, { recursive: true });
  const nombres = (await ejecutar('docker', enDb('ls', SPOOL)))
    .split('\n')
    .filter((n) => /^[0-9A-F]{8}([0-9A-F]{16}(\.[0-9A-F]{8}\.backup)?|\.history)$/.test(n));
  for (const nombre of nombres) {
    const { salida, fin } = lanzar('docker', enDb('cat', `${SPOOL}/${nombre}`));
    await Promise.all([
      fin,
      cifrar(salida, join(carpeta, `${marca(new Date())}_${nombre}.enc`), clave),
    ]);
    // Se borra del origen solo cuando la copia cifrada ya está completa.
    await ejecutar('docker', enDb('rm', `${SPOOL}/${nombre}`));
  }
  return nombres.length;
}

async function esperarArchivado(baseDeDatos) {
  for (let intento = 0; intento < 30; intento += 1) {
    const pendientes = await psql(
      `SELECT count(*) FROM pg_ls_dir('pg_wal/archive_status') f WHERE f LIKE '%.ready';`,
      baseDeDatos,
    );
    if (Number(pendientes) === 0) return;
    await new Promise((resolver) => setTimeout(resolver, 500));
  }
  throw new Error('El archivado de WAL no avanza.');
}

async function respaldarBase({ clave, destino, baseDeDatos }, forzada) {
  const carpeta = join(destino, 'base');
  await mkdir(carpeta, { recursive: true });
  const ultimo = (await listar(carpeta))
    .filter((n) => n.endsWith('.enc'))
    .sort()
    .at(-1);
  if (!forzada && ultimo && Date.now() - fechaDe(ultimo).getTime() < UN_DIA_MS) return null;

  const { salida, fin } = lanzar(
    'docker',
    enDb('pg_basebackup', '-U', 'postgres', '-D', '-', '-Ft', '-X', 'fetch', '-c', 'fast'),
  );
  const temporal = join(carpeta, 'en-curso.enc');
  await Promise.all([fin, cifrar(salida, temporal, clave)]);
  // La marca es la de finalización: la copia solo sirve para instantes posteriores.
  const nombre = `${marca(await horaDb(baseDeDatos))}.tar.enc`;
  await rename(temporal, join(carpeta, nombre));
  return nombre;
}

function almacen() {
  return new S3Client({
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:57070',
    region: process.env.S3_REGION || 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? '',
      secretAccessKey: process.env.S3_SECRET_KEY ?? '',
    },
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

/** Copia los objetos que faltan. Los adjuntos no se sobrescriben: cada versión tiene su clave. */
async function respaldarArchivos({ clave, destino }) {
  const cliente = almacen();
  const Bucket = process.env.S3_BUCKET || 'nexus';
  const raiz = resolve(destino, 'archivos');
  let copiados = 0;
  let ContinuationToken;
  do {
    const pagina = await cliente.send(new ListObjectsV2Command({ Bucket, ContinuationToken }));
    for (const { Key } of pagina.Contents ?? []) {
      const archivo = resolve(raiz, `${Key}.enc`);
      if (!archivo.startsWith(raiz)) throw new Error(`Clave de objeto inválida: ${Key}`);
      if ((await listar(dirname(archivo))).includes(archivo.slice(dirname(archivo).length + 1))) {
        continue;
      }
      await mkdir(dirname(archivo), { recursive: true });
      const objeto = await cliente.send(new GetObjectCommand({ Bucket, Key }));
      await cifrar(objeto.Body, archivo, clave);
      copiados += 1;
    }
    ContinuationToken = pagina.NextContinuationToken;
  } while (ContinuationToken);
  return copiados;
}

async function depurar({ destino }) {
  const ahora = new Date();
  for (const [subcarpeta, opciones] of [
    ['base', { conservarUltimo: true }],
    ['wal', {}],
  ]) {
    const carpeta = join(destino, subcarpeta);
    for (const nombre of vencidos(await listar(carpeta), ahora, opciones)) {
      await rm(join(carpeta, nombre));
    }
  }
}

/** HU-074 CA4: el fallo queda registrado y se avisa. Cada vía es independiente de las demás. */
async function alertar(error) {
  const detalle = `Falló el respaldo: ${error.message}`.replace(/\s+/g, ' ').slice(0, 300);
  console.error(JSON.stringify({ fecha: new Date().toISOString(), nivel: 'alerta', detalle }));
  try {
    mkdirSync(resolve(RAIZ, 'respaldos'), { recursive: true });
    appendFileSync(
      resolve(RAIZ, 'respaldos/alertas.log'),
      `${new Date().toISOString()} ${detalle}\n`,
    );
  } catch {
    console.error('No se pudo escribir el archivo de alertas.');
  }
  try {
    const texto = (valor) => `'${valor.replaceAll("'", "''")}'`;
    const destinatario = process.env.ALERTAS_CORREO || 'operaciones@nexus.test';
    await psql(
      `INSERT INTO operacion.alerta (tipo, detalle, fecha)
         VALUES ('respaldo', ${texto(detalle)}, now());
       INSERT INTO cola.correo (clave_evento, destinatario, asunto, cuerpo, proximo_intento,
                                creado_en)
         VALUES ('alerta:respaldo:' || gen_random_uuid(), ${texto(destinatario)},
                 'NEXUS: falló un respaldo', ${texto(detalle)}, now(), now());`,
      process.env.DB_NAME || 'nexus',
    );
  } catch {
    console.error('No se pudo registrar la alerta en la base de datos.');
  }
}

/**
 * HU-074 CA2: copia lo nuevo a una segunda ubicación (`RESPALDO_REPLICA_DIR`), que en producción
 * es otro disco, otro servidor o un bucket de otra región. En la demostración es otra carpeta.
 */
async function replicar({ destino }) {
  const replica = process.env.RESPALDO_REPLICA_DIR;
  if (!replica) return null;
  const destinoReplica = resolve(RAIZ, replica);
  if (destinoReplica === destino) throw new Error('La réplica debe ser otra ubicación.');
  await mkdir(destinoReplica, { recursive: true });
  // Solo agrega lo que falta: los respaldos ya cifrados no se reescriben.
  await cp(destino, destinoReplica, { recursive: true, force: false, errorOnExist: false });
  return destinoReplica;
}

export async function respaldar({ forzarBase = false } = {}) {
  const opciones = configuracion();
  const base = await respaldarBase(opciones, forzarBase);
  const segmentos = await respaldarWal(opciones);
  const archivos = await respaldarArchivos(opciones);
  await depurar(opciones);
  const replica = await replicar(opciones);
  return { base, segmentos, archivos, replica };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).at(-1))) {
  try {
    const resumen = await respaldar({ forzarBase: process.argv.includes('--base') });
    console.log(JSON.stringify({ respaldo: 'correcto', ...resumen }));
  } catch (error) {
    await alertar(error);
    process.exit(1);
  }
}
