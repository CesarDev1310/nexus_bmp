// Deja la base de desarrollo `nexus` vacía y migrada, lista para sembrar. Nunca en producción.
// Las corridas de extremo a extremo escriben en esta misma base: reinicie antes de una demostración.
import { Client } from 'pg';
import { cargarArchivoEnv } from '../src/shared/entorno';
import { EnvSecretsProvider } from '../src/shared/secretos';

async function reiniciar(): Promise<void> {
  cargarArchivoEnv();
  if (process.env.NODE_ENV === 'production') {
    throw new Error('El reinicio de la base no corre en producción.');
  }
  const base = process.env.DB_NAME ?? 'nexus';
  if (base !== 'nexus') {
    throw new Error(`Solo se reinicia la base de desarrollo «nexus», no «${base}».`);
  }
  const secretos = new EnvSecretsProvider();
  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    database: base,
    user: 'nexus_migrator',
    password: secretos.obtener('DB_MIGRATOR_PASSWORD'),
  });
  await db.connect();
  try {
    for (const esquema of ['identidad', 'cola', 'operacion']) {
      await db.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
    }
    await db.query('DROP SCHEMA IF EXISTS public CASCADE');
    await db.query('CREATE SCHEMA public');
  } finally {
    await db.end();
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { migrar } = require('../scripts/migrate') as {
    migrar: (opciones: { database: string }) => Promise<void>;
  };
  await migrar({ database: base });
  console.log('Base de desarrollo reiniciada y migrada.');
}

reiniciar().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
