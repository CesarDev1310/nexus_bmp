// Aplica las migraciones con el rol dueño del esquema (nunca con el rol de la aplicación).
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

async function migrar({ database } = {}) {
  const env = resolve(__dirname, '../../../.env');
  if (existsSync(env)) require('dotenv').config({ path: env, quiet: true });

  const password = process.env.DB_MIGRATOR_PASSWORD;
  if (!password) throw new Error('Falta el secreto DB_MIGRATOR_PASSWORD');

  const { runner } = await import('node-pg-migrate');
  await runner({
    databaseUrl: {
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 55432),
      database: database ?? process.env.DB_NAME ?? 'nexus',
      user: 'nexus_migrator',
      password,
    },
    dir: resolve(__dirname, '../migrations'),
    migrationsTable: 'pgmigrations',
    direction: 'up',
    count: Infinity,
    log: () => {},
  });
}

module.exports = { migrar };

if (require.main === module) {
  migrar().then(
    () => console.log('Migraciones aplicadas.'),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
