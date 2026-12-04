// HU-005: aislamiento de datos multiempresa.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql } from 'kysely';
import type { Client } from 'pg';
import { TenantDb } from '../src/shared/base-de-datos';
import { claveTenant } from '../src/shared/clave-tenant';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
import { clientePg } from './soporte/pg';
import { RecursoPruebaModule } from './soporte/recurso-prueba';

let app: NestExpressApplication;
let datos: Datos;
let comoApp: Client;
let empresaA: string;
let empresaB: string;
let ana: UsuarioPrueba;
let recursoA: string;
let recursoB: string;

beforeAll(async () => {
  app = await crearApp(new RelojFalso(), [RecursoPruebaModule]);
  datos = await Datos.abrir();
  comoApp = await clientePg('nexus_app');
  empresaA = await datos.empresa();
  empresaB = await datos.empresa();
  ana = await datos.usuario(empresaA);
  await datos.usuario(empresaB);
  recursoA = await datos.recurso(empresaA, 'secreto de A');
  recursoB = await datos.recurso(empresaB, 'secreto de B');
});

afterAll(async () => {
  await comoApp.end();
  await datos.cerrar();
  await app.close();
});

async function sesionDeAna(): Promise<Cliente> {
  const cliente = new Cliente(app);
  expect((await cliente.login(ana.correo)).status).toBe(200);
  return cliente;
}

describe('Base de datos', () => {
  it('TC-005: sin contexto de empresa no devuelve filas', async () => {
    for (const tabla of ['empresa', 'usuario', 'auditoria_evento', 'recurso_prueba']) {
      const { rows } = await comoApp.query(`SELECT count(*)::int AS n FROM ${tabla}`);
      expect([tabla, rows[0].n]).toEqual([tabla, 0]);
    }
  });

  it('TC-005: una conexión del pool no hereda el contexto de la transacción anterior', async () => {
    const db = app.get(TenantDb);
    const contar = (trx: Parameters<Parameters<TenantDb['sinEmpresa']>[0]>[0]) =>
      sql<{ n: number }>`select count(*)::int as n from usuario`.execute(trx);

    for (let i = 0; i < 30; i += 1) {
      expect((await db.enEmpresa(empresaA, contar)).rows[0].n).toBeGreaterThan(0);
      expect((await db.sinEmpresa(contar)).rows[0].n).toBe(0);
    }
  });

  it('TC-006: el rol de la aplicación no puede evadir RLS', async () => {
    await expect(comoApp.query('ALTER TABLE usuario DISABLE ROW LEVEL SECURITY')).rejects.toThrow(
      /must be owner|permission denied/,
    );
    const { rows } = await comoApp.query(`
      SELECT rolsuper, rolbypassrls,
             EXISTS (SELECT 1 FROM pg_tables WHERE tableowner = current_user) AS duenio,
             pg_has_role(current_user, 'nexus_migrator', 'member') AS hereda
      FROM pg_roles WHERE rolname = current_user`);
    expect(rows[0]).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      duenio: false,
      hereda: false,
    });
  });

  it('CA7: las tablas de identidad solo se alcanzan con las funciones restringidas', async () => {
    for (const tabla of ['cuenta', 'sesion', 'token_acceso', 'token_refresco', 'peticion']) {
      await expect(comoApp.query(`SELECT * FROM identidad.${tabla}`)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it('impide escribir filas de otra empresa aun con consultas erróneas', async () => {
    await comoApp.query('BEGIN');
    await comoApp.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresaA]);
    const cambiadas = await comoApp.query(`UPDATE recurso_prueba SET nombre = 'x' WHERE id = $1`, [
      recursoB,
    ]);
    expect(cambiadas.rowCount).toBe(0);
    await expect(
      comoApp.query(`INSERT INTO recurso_prueba (empresa_id, nombre) VALUES ($1, 'x')`, [empresaB]),
    ).rejects.toThrow(/row-level security/);
    await comoApp.query('ROLLBACK');
  });

  it('TC-007: toda tabla operativa tiene empresa_id obligatorio y RLS forzada', async () => {
    const plataforma = ['pgmigrations', 'auditoria_plataforma', 'auditoria_contexto_plataforma'];
    const tablas = await datos.sinEmpresa<{
      tabla: string;
      rls: boolean;
      forzada: boolean;
      politicas: number;
      empresa_obligatoria: boolean;
    }>(`
      SELECT c.relname AS tabla, c.relrowsecurity AS rls, c.relforcerowsecurity AS forzada,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas,
             EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
                     AND a.attname = 'empresa_id' AND a.attnotnull) AS empresa_obligatoria
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`);

    const operativas = tablas.filter((t) => !plataforma.includes(t.tabla));
    expect(operativas.length).toBeGreaterThanOrEqual(5);
    for (const t of operativas) {
      expect(t).toMatchObject({ rls: true, forzada: true, politicas: 1 });
      // `empresa` es la propia empresa: su política filtra por `id`.
      if (t.tabla !== 'empresa') expect([t.tabla, t.empresa_obligatoria]).toEqual([t.tabla, true]);
    }
  });
});

describe('API con usuarios autenticados', () => {
  it('TC-008: pedir un recurso de otra empresa devuelve 404 y queda auditado', async () => {
    const cliente = await sesionDeAna();

    const propio = await cliente.get(`/recursos-prueba/${recursoA}`);
    const ajeno = await cliente.get(`/recursos-prueba/${recursoB}`);

    expect(propio.status).toBe(200);
    expect(ajeno.status).toBe(404);
    expect(JSON.stringify(ajeno.body)).not.toContain('secreto');
    const eventos = await datos.eventos(empresaA, ana.id);
    expect(eventos).toContainEqual(
      expect.objectContaining({
        accion: 'acceso.denegado',
        entidad: 'recurso_prueba',
        entidad_id: recursoB,
        resultado: 'denegado',
        correlacion_id: ajeno.body.correlacionId,
      }),
    );
    expect(await datos.eventos(empresaB)).toHaveLength(0);
  });

  it('TC-008: el listado solo contiene filas de la empresa de la sesión', async () => {
    const cliente = await sesionDeAna();
    const lista = await cliente.get('/recursos-prueba');
    expect(lista.body).toEqual([{ id: recursoA, nombre: 'secreto de A' }]);
  });

  it('un acceso sin permiso (403) también se audita', async () => {
    const cliente = await sesionDeAna();
    const respuesta = await cliente.get('/recursos-prueba/prohibido');

    expect(respuesta.status).toBe(403);
    expect(await datos.eventos(empresaA, ana.id)).toContainEqual(
      expect.objectContaining({
        accion: 'acceso.denegado',
        correlacion_id: respuesta.body.correlacionId,
      }),
    );
  });

  it.each(['empresa_id', 'empresaId'])(
    'TC-009: rechaza %s enviado por el cliente',
    async (campo) => {
      const cliente = await sesionDeAna();

      const enCuerpo = await cliente.post('/recursos-prueba', { nombre: 'x', [campo]: empresaB });
      const anidado = await cliente.post('/recursos-prueba', {
        nombre: 'x',
        extra: { [campo]: empresaB },
      });
      const enUrl = await cliente.get(`/recursos-prueba?${campo}=${empresaB}`);

      for (const respuesta of [enCuerpo, anidado, enUrl]) {
        expect(respuesta.status).toBe(422);
        expect(respuesta.body.campo).toBe('empresa_id');
      }
      const enB = await datos.enEmpresa(empresaB, 'SELECT * FROM recurso_prueba');
      expect(enB).toHaveLength(1);
    },
  );

  it('TC-009: lo creado queda en la empresa de la sesión', async () => {
    const cliente = await sesionDeAna();
    const creado = await cliente.post('/recursos-prueba', { nombre: 'nuevo en A' });

    expect(creado.status).toBe(201);
    const filas = await datos.enEmpresa(empresaA, 'SELECT * FROM recurso_prueba WHERE id = $1', [
      creado.body.id,
    ]);
    expect(filas).toHaveLength(1);
  });
});

describe('CA4: claves separadas por empresa', () => {
  it('antepone la empresa y rechaza partes que salgan de su prefijo', () => {
    expect(claveTenant(empresaA, 'adjuntos', 'a.pdf')).toBe(`empresa/${empresaA}/adjuntos/a.pdf`);
    expect(() => claveTenant(empresaA, '..', empresaB)).toThrow();
    expect(() => claveTenant(empresaA, `x/${empresaB}`)).toThrow();
    expect(() => claveTenant('otra', 'a')).toThrow();
  });
});
