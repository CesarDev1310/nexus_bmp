// Carga las empresas y usuarios de prueba. Nunca en producción. Puede repetirse.
import * as argon2 from 'argon2';
import { Client } from 'pg';
import { ROLES_PREDEFINIDOS } from '../src/modules/accesos/domain/permisos';
import { cargarArchivoEnv } from '../src/shared/entorno';
import { EnvSecretsProvider } from '../src/shared/secretos';
import { EMPRESAS, SUPERADMINS } from './datos';
import { activarFactoresDemo } from './mfa-demo';

type Empresa = (typeof EMPRESAS)[number];

async function sembrarSuperadmins(db: Client, hash: string): Promise<void> {
  for (const { correo, nombres, apellidos } of SUPERADMINS) {
    await db.query(
      `INSERT INTO identidad.cuenta (correo, password_hash, estado, nombres, apellidos,
                                     mfa_obligatorio)
       VALUES ($1, $2, 'Activo', $3, $4, true)
       ON CONFLICT (correo_normalizado) DO NOTHING`,
      [correo, hash, nombres, apellidos],
    );
  }
}

async function sembrarUsuarios(db: Client, empresa: Empresa, hash: string): Promise<void> {
  for (const u of empresa.usuarios) {
    const roles = u.roles ?? [];
    if (!roles.includes('auditor')) roles.push('colaborador');

    const existente = await db.query<{ id: string }>(
      'SELECT usuario_id AS id FROM identidad.cuenta WHERE correo = $1',
      [u.correo],
    );
    let id = existente.rows[0]?.id;
    if (!id) {
      const { rows } = await db.query<{ id: string }>(
        'INSERT INTO usuario (empresa_id, nombres, apellidos) VALUES ($1, $2, $3) RETURNING id',
        [empresa.id, u.nombres, u.apellidos],
      );
      id = rows[0].id;
      await db.query(
        `INSERT INTO identidad.cuenta (usuario_id, empresa_id, correo, password_hash, estado,
                                       mfa_obligatorio)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, empresa.id, u.correo, hash, u.estado ?? 'Activo', roles.includes('administrador')],
      );
    }
    // Cuentas sembradas por una versión anterior: el segundo factor pasó a ser obligatorio.
    if (roles.includes('administrador')) {
      await db.query('UPDATE identidad.cuenta SET mfa_obligatorio = true WHERE usuario_id = $1', [
        id,
      ]);
    }
    await db.query(
      `INSERT INTO usuario_rol (empresa_id, usuario_id, rol_id)
       SELECT $1, $2, r.id FROM rol r WHERE r.clave = ANY($3)
       ON CONFLICT DO NOTHING`,
      [empresa.id, id, roles],
    );
  }
}

const porCorreo = `(SELECT usuario_id FROM identidad.cuenta WHERE correo = $1)`;

async function sembrarAreas(db: Client, empresa: Empresa): Promise<void> {
  for (const area of empresa.areas ?? []) {
    await db.query(
      `INSERT INTO area (empresa_id, nombre, padre_id, jefe_id)
       SELECT $2, $3::varchar, (SELECT id FROM area WHERE nombre = $4), ${porCorreo}
       WHERE NOT EXISTS (SELECT 1 FROM area WHERE nombre = $3::varchar)`,
      [area.jefe ?? null, empresa.id, area.nombre, area.padre ?? null],
    );
  }
  for (const u of empresa.usuarios) {
    if (!u.area) continue;
    await db.query(
      `UPDATE usuario SET area_id = (SELECT id FROM area WHERE nombre = $2)
       WHERE id = ${porCorreo} AND area_id IS NULL`,
      [u.correo, u.area],
    );
  }
  if (empresa.respaldo) {
    await db.query(
      `UPDATE empresa SET aprobador_respaldo_id = ${porCorreo}
       WHERE id = $2 AND aprobador_respaldo_id IS NULL`,
      [empresa.respaldo, empresa.id],
    );
  }
}

async function sembrarTipos(db: Client, empresa: Empresa): Promise<void> {
  for (const tipo of empresa.tipos ?? []) {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO tipo_solicitud (empresa_id, nombre, flujo_actual)
       VALUES ($1, $2, 1) ON CONFLICT DO NOTHING RETURNING id`,
      [empresa.id, tipo.nombre],
    );
    if (rows.length === 0) continue;
    await db.query(
      `INSERT INTO tipo_version (empresa_id, tipo_id, numero, campos, adjuntos, fecha_creacion)
       VALUES ($1, $2, 1, $3::jsonb, $4::jsonb, now())`,
      [empresa.id, rows[0].id, JSON.stringify(tipo.campos), JSON.stringify(tipo.adjuntos)],
    );
    await db.query(
      `INSERT INTO flujo_version (empresa_id, tipo_id, numero, etapas, fecha_creacion)
       VALUES ($1, $2, 1, $3::jsonb, now())`,
      [empresa.id, rows[0].id, JSON.stringify(tipo.etapas)],
    );
  }
}

async function sembrarModulos(db: Client, empresa: Empresa): Promise<void> {
  await db.query(
    `UPDATE empresa
     SET modulos = modulos || ARRAY(SELECT m FROM unnest($2::text[]) m WHERE m <> ALL(modulos))
     WHERE id = $1`,
    [empresa.id, empresa.modulos ?? []],
  );
  for (const centro of empresa.centros ?? []) {
    await db.query(
      `INSERT INTO centro_costo (empresa_id, codigo, nombre, area_id, fecha_creacion)
       SELECT $1, $2, $3, a.id, now() FROM area a WHERE a.nombre = $4
       ON CONFLICT DO NOTHING`,
      [empresa.id, centro.codigo, centro.nombre, centro.area],
    );
  }
  for (const { tipo, categorias } of empresa.gastos ?? []) {
    await db.query(
      `INSERT INTO catalogo_gasto (empresa_id, clase, nombre, fecha_creacion)
       VALUES ($1, 'tipo', $2, now()) ON CONFLICT DO NOTHING`,
      [empresa.id, tipo],
    );
    for (const categoria of categorias) {
      await db.query(
        `INSERT INTO catalogo_gasto (empresa_id, clase, nombre, tipo_id, fecha_creacion)
         SELECT $1, 'categoria', $3, t.id, now() FROM catalogo_gasto t
         WHERE t.clase = 'tipo' AND t.nombre = $2
         ON CONFLICT DO NOTHING`,
        [empresa.id, tipo, categoria],
      );
    }
  }
}

async function sembrarEmpresa(db: Client, empresa: Empresa, hash: string): Promise<void> {
  await db.query('BEGIN');
  // RLS también rige para el dueño de las tablas.
  await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresa.id]);
  await db.query(
    `INSERT INTO empresa (id, razon_social, nombre_comercial, identificador_tributario,
                          pais, moneda, zona_horaria, estado, pausada_desde, direccion,
                          correo_contacto, telefono_contacto)
     VALUES ($1, $2, $2, $3, 'PE', 'PEN', 'America/Lima', $4::varchar,
             CASE WHEN $4::varchar = 'Activa' THEN NULL ELSE now() END,
             'Av. Arequipa 100', 'contacto@andina.test', '+51987654321')
     ON CONFLICT (id) DO NOTHING`,
    [empresa.id, empresa.razonSocial, empresa.ruc, empresa.estado],
  );
  for (const rol of ROLES_PREDEFINIDOS) {
    await db.query(
      `INSERT INTO rol (empresa_id, nombre, clave, permisos, especiales)
       VALUES ($1, $2, $3, $4::jsonb, $5) ON CONFLICT DO NOTHING`,
      [empresa.id, rol.nombre, rol.clave, JSON.stringify(rol.permisos), rol.especiales],
    );
  }
  await sembrarUsuarios(db, empresa, hash);
  await sembrarAreas(db, empresa);
  await sembrarTipos(db, empresa);
  await sembrarModulos(db, empresa);
  await db.query('COMMIT');
}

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
    await sembrarSuperadmins(db, hash);
    for (const empresa of EMPRESAS) await sembrarEmpresa(db, empresa, hash);
    await activarFactoresDemo(db, Buffer.from(secretos.obtener('APP_ENCRYPTION_KEY'), 'hex'));
    console.log('Datos de prueba cargados.');
  } finally {
    await db.end();
  }
}

sembrar().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
