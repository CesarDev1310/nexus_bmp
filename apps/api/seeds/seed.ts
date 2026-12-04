// Carga las empresas y usuarios de prueba. Nunca en producción.
import * as argon2 from 'argon2';
import { Client } from 'pg';
import { cargarArchivoEnv } from '../src/shared/entorno';
import { EnvSecretsProvider } from '../src/shared/secretos';
import { EMPRESAS } from './datos';

async function sembrar(): Promise<void> {
  cargarArchivoEnv();
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Los datos semilla no se cargan en producción.');
  }
  const secretos = new EnvSecretsProvider();
  const hash = await argon2.hash(secretos.obtener('SEED_PASSWORD'), { type: argon2.argon2id });
  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    database: process.env.DB_NAME ?? 'nexus',
    user: 'nexus_migrator',
    password: secretos.obtener('DB_MIGRATOR_PASSWORD'),
  });
  await db.connect();
  try {
    for (const empresa of EMPRESAS) {
      await db.query('BEGIN');
      // RLS también rige para el dueño de las tablas.
      await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresa.id]);
      await db.query(
        `INSERT INTO empresa (id, razon_social, nombre_comercial, identificador_tributario,
                              pais, moneda, zona_horaria, estado)
         VALUES ($1, $2, $2, $3, 'PE', 'PEN', 'America/Lima', $4)
         ON CONFLICT (id) DO NOTHING`,
        [empresa.id, empresa.razonSocial, empresa.ruc, empresa.estado],
      );
      for (const [correo, nombres, apellidos, estado] of empresa.usuarios) {
        const existe = await db.query('SELECT 1 FROM identidad.cuenta WHERE correo = $1', [correo]);
        if (existe.rowCount) continue;
        const { rows } = await db.query<{ id: string }>(
          'INSERT INTO usuario (empresa_id, nombres, apellidos) VALUES ($1, $2, $3) RETURNING id',
          [empresa.id, nombres, apellidos],
        );
        await db.query(
          `INSERT INTO identidad.cuenta (usuario_id, empresa_id, correo, password_hash, estado)
           VALUES ($1, $2, $3, $4, $5)`,
          [rows[0].id, empresa.id, correo, hash, estado],
        );
      }
      await db.query('COMMIT');
    }
    console.log('Datos de prueba cargados.');
  } finally {
    await db.end();
  }
}

sembrar().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
