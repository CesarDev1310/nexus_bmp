import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

/** Carga el `.env` de la raíz del monorepo, si existe, sin pisar variables ya definidas. */
export function cargarArchivoEnv(): void {
  const ruta = resolve(__dirname, '../../../../.env');
  if (existsSync(ruta)) config({ path: ruta, quiet: true });
}
