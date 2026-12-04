import { Client } from 'pg';
import { EnvSecretsProvider } from '../../src/shared/secretos';

export async function clientePg(rol: 'nexus_app' | 'nexus_migrator'): Promise<Client> {
  const secretos = new EnvSecretsProvider();
  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    database: 'nexus_test',
    user: rol,
    password: secretos.obtener(rol === 'nexus_app' ? 'DB_APP_PASSWORD' : 'DB_MIGRATOR_PASSWORD'),
  });
  await db.connect();
  return db;
}
