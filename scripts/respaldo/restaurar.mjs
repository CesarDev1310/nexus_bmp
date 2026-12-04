// Restaura a un punto en el tiempo en un contenedor aislado (HU-074 CA1 y CA3). No toca la
// base en servicio. Uso: node scripts/respaldo/restaurar.mjs [--hasta 2026-12-03T10:59:00Z]
//   [--nombre nexus-restauracion] [--puerto 55499]
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { descifrar } from './cifrado.mjs';
import { configuracion, ejecutar, lanzar } from './entorno.mjs';
import { fechaDe } from './retencion.mjs';

const IMAGEN = 'postgres:16-alpine';
const DATOS = '/var/lib/postgresql/data';

async function volcar(archivo, clave, volumen, comando) {
  const contenido = await descifrar(archivo, clave);
  let fallo;
  contenido.on('error', (error) => (fallo = error));
  const { fin } = lanzar(
    'docker',
    ['run', '-i', '--rm', '-v', `${volumen}:${DATOS}`, IMAGEN, 'sh', '-c', comando],
    { entrada: contenido },
  );
  await fin;
  if (fallo) throw fallo;
}

export async function retirar(nombre) {
  await ejecutar('docker', ['rm', '-f', nombre]).catch(() => {});
  await ejecutar('docker', ['volume', 'rm', '-f', nombre]).catch(() => {});
}

export async function restaurar({ hasta, nombre = 'nexus-restauracion', puerto = 55499 } = {}) {
  const { clave, destino } = configuracion();
  const bases = (await readdir(join(destino, 'base'))).filter((n) => n.endsWith('.tar.enc')).sort();
  const base = bases.filter((n) => !hasta || fechaDe(n) <= hasta).at(-1);
  if (!base) throw new Error('No hay una copia base anterior al punto pedido.');

  await retirar(nombre);
  await ejecutar('docker', ['volume', 'create', nombre]);
  await volcar(join(destino, 'base', base), clave, nombre, `tar -x -C ${DATOS}`);

  // Si un segmento se archivó más de una vez, vale la última copia.
  const segmentos = new Map();
  for (const archivo of (await readdir(join(destino, 'wal'))).sort()) {
    const partes = /^\d{8}T\d{6}Z_(.+)\.enc$/.exec(archivo);
    if (partes) segmentos.set(partes[1], archivo);
  }
  for (const [segmento, archivo] of segmentos) {
    await volcar(
      join(destino, 'wal', archivo),
      clave,
      nombre,
      `mkdir -p ${DATOS}/wal_restaurar && cat > ${DATOS}/wal_restaurar/${segmento}`,
    );
  }

  const ajustes = [
    `restore_command = 'cp ${DATOS}/wal_restaurar/%f %p'`,
    // El parámetro no admite el formato ISO con T y Z.
    ...(hasta
      ? [`recovery_target_time = '${hasta.toISOString().replace('T', ' ').replace('Z', '+00')}'`]
      : []),
    "recovery_target_action = 'promote'",
  ];
  await ejecutar(
    'docker',
    [
      'run',
      '-i',
      '--rm',
      '-v',
      `${nombre}:${DATOS}`,
      IMAGEN,
      'sh',
      '-c',
      `cat >> ${DATOS}/postgresql.auto.conf && touch ${DATOS}/recovery.signal && ` +
        `rm -rf ${DATOS}/wal_archivo && chown -R postgres:postgres ${DATOS} && chmod 700 ${DATOS}`,
    ],
    { entrada: `\n${ajustes.join('\n')}\n` },
  );

  await ejecutar('docker', [
    'run',
    '-d',
    '--name',
    nombre,
    '-p',
    `127.0.0.1:${puerto}:5432`,
    '-v',
    `${nombre}:${DATOS}`,
    IMAGEN,
    'postgres',
    '-c',
    'archive_mode=off',
  ]);
  await esperarRecuperacion(nombre);
  return { nombre, puerto, base };
}

async function esperarRecuperacion(nombre) {
  for (let intento = 0; intento < 120; intento += 1) {
    const estado = await ejecutar('docker', [
      'exec',
      nombre,
      'psql',
      '-U',
      'postgres',
      '-h',
      '127.0.0.1',
      '-qtAc',
      'SELECT pg_is_in_recovery()',
    ]).catch(() => '');
    if (estado.trim() === 'f') return;
    const activo = await ejecutar('docker', ['inspect', '-f', '{{.State.Running}}', nombre]);
    if (activo.trim() !== 'true') {
      const registro = await ejecutar('docker', ['logs', '--tail', '12', nombre], {
        conErrores: true,
      });
      throw new Error(`La restauración se detuvo:
${registro}`);
    }
    await new Promise((resolver) => setTimeout(resolver, 1000));
  }
  throw new Error('La recuperación no terminó a tiempo.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opcion = (nombre) => {
    const indice = process.argv.indexOf(`--${nombre}`);
    return indice === -1 ? undefined : process.argv[indice + 1];
  };
  const hasta = opcion('hasta') ? new Date(opcion('hasta')) : undefined;
  if (hasta && Number.isNaN(hasta.getTime())) throw new Error('Fecha inválida en --hasta.');
  const resultado = await restaurar({
    hasta,
    nombre: opcion('nombre'),
    puerto: opcion('puerto') ? Number(opcion('puerto')) : undefined,
  });
  console.log(JSON.stringify(resultado));
}
