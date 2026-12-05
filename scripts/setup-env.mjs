// Crea o completa `.env` a partir de `.env.example`, generando los secretos que falten.
// Nunca cambia un valor ya definido.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const GENERADOS = {
  DB_SUPERUSER_PASSWORD: 24,
  DB_MIGRATOR_PASSWORD: 24,
  DB_APP_PASSWORD: 24,
  S3_ACCESS_KEY: 10,
  S3_SECRET_KEY: 24,
  APP_ENCRYPTION_KEY: 32,
  METRICS_TOKEN: 24,
  BACKUP_KEY: 32,
};

const destino = new URL('../.env', import.meta.url);
const plantilla = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const actual = existsSync(destino) ? readFileSync(destino, 'utf8') : null;

const generar = (nombre) => randomBytes(GENERADOS[nombre]).toString('hex');
const completar = (linea) =>
  linea.replace(/^(\w+)=$/, (igual, nombre) =>
    GENERADOS[nombre] ? `${nombre}=${generar(nombre)}` : igual,
  );

let contenido;
if (actual === null) {
  contenido = plantilla.split('\n').map(completar).join('\n');
} else {
  const definidas = new Set([...actual.matchAll(/^(\w+)=/gm)].map((m) => m[1]));
  const nuevas = plantilla
    .split('\n')
    .filter((linea) => {
      const nombre = linea.match(/^(\w+)=/)?.[1];
      return nombre && !definidas.has(nombre);
    })
    .map(completar);
  const completado = actual.split('\n').map(completar).join('\n');
  contenido = nuevas.length
    ? `${completado.replace(/\n*$/, '\n')}${nuevas.join('\n')}\n`
    : completado;
}

if (contenido === actual) {
  console.log('.env ya está completo; no se modifica.');
} else {
  writeFileSync(destino, contenido, { mode: 0o600 });
  console.log(actual === null ? '.env creado.' : '.env completado con las variables nuevas.');
}
