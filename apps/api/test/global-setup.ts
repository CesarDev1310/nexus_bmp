import './entorno-pruebas';
import { clientePg } from './soporte/pg';

/** Base vacía, migraciones y tabla ficticia de pruebas (TC-004). */
export default async function prepararBase(): Promise<void> {
  const db = await clientePg('nexus_migrator');
  try {
    for (const esquema of ['identidad', 'cola', 'operacion']) {
      await db.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
    }
    await db.query('DROP SCHEMA IF EXISTS public CASCADE');
    await db.query('CREATE SCHEMA public');

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { migrar } = require('../scripts/migrate') as {
      migrar: (opciones: { database: string }) => Promise<void>;
    };
    await migrar({ database: 'nexus_test' });

    // Recurso que solo existe en pruebas: R0 todavía no tiene recursos de negocio.
    await db.query(`
      CREATE TABLE recurso_prueba (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        empresa_id  uuid NOT NULL REFERENCES empresa (id),
        nombre      text NOT NULL,
        estado      text NOT NULL DEFAULT 'Pendiente'
      );
      ALTER TABLE recurso_prueba ENABLE ROW LEVEL SECURITY;
      ALTER TABLE recurso_prueba FORCE ROW LEVEL SECURITY;
      CREATE POLICY aislamiento ON recurso_prueba
        USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());
      GRANT SELECT, INSERT, UPDATE ON recurso_prueba TO nexus_app;
    `);
  } finally {
    await db.end();
  }
}
