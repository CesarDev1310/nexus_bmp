// Utilidades compartidas por los scripts de respaldo y restauración.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(fileURLToPath(import.meta.url), '../../..');

/** Lee el `.env` de la raíz sin pisar variables ya definidas. */
export function cargarEnv() {
  const archivo = resolve(RAIZ, '.env');
  if (!existsSync(archivo)) return;
  for (const linea of readFileSync(archivo, 'utf8').split('\n')) {
    const partes = /^(\w+)=(.*?)\r?$/.exec(linea);
    if (partes && process.env[partes[1]] === undefined) process.env[partes[1]] = partes[2];
  }
}

export function configuracion() {
  cargarEnv();
  const clave = process.env.BACKUP_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(clave)) throw new Error('Falta BACKUP_KEY (64 caracteres hex).');
  return {
    clave: Buffer.from(clave, 'hex'),
    destino: resolve(RAIZ, process.env.RESPALDO_DIR || './respaldos'),
    baseDeDatos: process.env.DB_NAME || 'nexus',
  };
}

/** Ejecuta un comando y entrega su salida estándar como flujo; falla si el código no es 0. */
export function lanzar(comando, argumentos, { entrada } = {}) {
  const proceso = spawn(comando, argumentos, {
    cwd: RAIZ,
    stdio: [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  let errores = '';
  proceso.stderr.on('data', (trozo) => (errores = (errores + trozo).slice(-2000)));
  const fin = new Promise((resolver, rechazar) => {
    proceso.on('error', rechazar);
    proceso.on('close', (codigo) =>
      codigo === 0
        ? resolver()
        : rechazar(new Error(`${comando} terminó con ${codigo}: ${errores.trim()}`)),
    );
  });
  if (typeof entrada === 'string') proceso.stdin.end(entrada);
  else if (entrada) entrada.on('error', () => proceso.kill()).pipe(proceso.stdin);
  return { salida: proceso.stdout, errores: proceso.stderr, fin };
}

export async function ejecutar(comando, argumentos, opciones = {}) {
  const { salida, errores, fin } = lanzar(comando, argumentos, opciones);
  const trozos = [];
  salida.on('data', (trozo) => trozos.push(trozo));
  if (opciones.conErrores) errores.on('data', (trozo) => trozos.push(trozo));
  await fin;
  return Buffer.concat(trozos).toString('utf8');
}

export const enDb = (...argumentos) => ['compose', 'exec', '-T', 'db', ...argumentos];

export const psql = (sql, base) =>
  ejecutar('docker', enDb('psql', '-U', 'postgres', '-d', base, '-qtA', '-v', 'ON_ERROR_STOP=1'), {
    entrada: sql,
  });

/** Hora del servidor de base de datos: la misma referencia que usa la recuperación. */
export async function horaDb(base) {
  const texto = await psql(
    `SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');`,
    base,
  );
  return new Date(texto.trim());
}
