// Crea `.env` a partir de `.env.example` con contraseñas de base de datos aleatorias.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const destino = new URL('../.env', import.meta.url);
if (existsSync(destino)) {
  console.log('.env ya existe; no se modifica.');
  process.exit(0);
}

const plantilla = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const contenido = plantilla.replace(
  /^(DB_\w+_PASSWORD)=$/gm,
  (_, nombre) => `${nombre}=${randomBytes(24).toString('hex')}`,
);
writeFileSync(destino, contenido, { mode: 0o600 });
console.log('.env creado.');
