// Datos para la prueba de carga (HU-076, D-17): 100 empresas con 200 usuarios cada una y un
// historial de solicitudes, en la base aparte `nexus_carga`, que se borra y se crea de nuevo.
//   npx ts-node seeds/carga.ts
import * as argon2 from 'argon2';
import { Client } from 'pg';
import { ROLES_PREDEFINIDOS } from '../src/modules/accesos/domain/permisos';
import { cargarArchivoEnv } from '../src/shared/entorno';
import { EnvSecretsProvider } from '../src/shared/secretos';

const BASE = 'nexus_carga';
const EMPRESAS = 100;
const USUARIOS = 200;
/** Los primeros usuarios de cada empresa son jefes de un área cada uno. */
const AREAS = 10;
const SOLICITUDES = 100;

const CAMPOS = [
  { id: 'monto', etiqueta: 'Importe', tipo: 'importe', obligatorio: true, principal: true },
  { id: 'detalle', etiqueta: 'Detalle', tipo: 'texto_largo', obligatorio: false },
];
const ETAPAS = [{ tipo: 'jefe_area', plazoHoras: 48 }];

async function conectar(user: string, password: string, database: string): Promise<Client> {
  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    database,
    user,
    password,
  });
  await db.connect();
  return db;
}

async function crearBase(secretos: EnvSecretsProvider): Promise<void> {
  const db = await conectar('postgres', secretos.obtener('DB_SUPERUSER_PASSWORD'), 'postgres');
  try {
    await db.query(`DROP DATABASE IF EXISTS ${BASE} WITH (FORCE)`);
    await db.query(`CREATE DATABASE ${BASE} OWNER nexus_migrator`);
    await db.query(`REVOKE ALL ON DATABASE ${BASE} FROM PUBLIC`);
    await db.query(`GRANT CONNECT ON DATABASE ${BASE} TO nexus_app`);
  } finally {
    await db.end();
  }
}

async function sembrarEmpresa(db: Client, numero: number, hash: string): Promise<void> {
  await db.query('BEGIN');
  const { rows } = await db.query<{ id: string }>('SELECT gen_random_uuid() AS id');
  const empresa = rows[0].id;
  await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresa]);
  const nombre = `Empresa de carga ${numero}`;
  await db.query(
    `INSERT INTO empresa (id, razon_social, nombre_comercial, identificador_tributario, pais,
                          moneda, zona_horaria, estado)
     VALUES ($1, $2, $2, $3, 'PE', 'PEN', 'America/Lima', 'Activa')`,
    [empresa, nombre, `20${String(numero).padStart(9, '0')}`],
  );
  for (const rol of ROLES_PREDEFINIDOS) {
    await db.query(
      `INSERT INTO rol (empresa_id, nombre, clave, permisos, especiales)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [empresa, rol.nombre, rol.clave, JSON.stringify(rol.permisos), rol.especiales],
    );
  }

  await db.query(
    `CREATE TEMP TABLE persona ON COMMIT DROP AS
     SELECT n, gen_random_uuid() AS id FROM generate_series(1, ${USUARIOS}) AS n`,
  );
  await db.query(
    `INSERT INTO usuario (id, empresa_id, nombres, apellidos)
     SELECT id, $1, 'Persona ' || n, 'De carga' FROM persona`,
    [empresa],
  );
  await db.query(
    `INSERT INTO identidad.cuenta (usuario_id, empresa_id, correo, password_hash, estado,
                                   mfa_obligatorio)
     SELECT id, $1, 'u' || n || '@e' || $2::int || '.carga.test', $3, 'Activo', false
     FROM persona`,
    [empresa, numero, hash],
  );
  await db.query(
    `INSERT INTO usuario_rol (empresa_id, usuario_id, rol_id)
     SELECT $1, p.id, r.id FROM persona p
     JOIN rol r ON r.clave = 'colaborador' OR (r.clave = 'jefe_area' AND p.n <= ${AREAS})`,
    [empresa],
  );
  await db.query(
    `INSERT INTO area (empresa_id, nombre, jefe_id)
     SELECT $1, 'Área ' || n, id FROM persona WHERE n <= ${AREAS}`,
    [empresa],
  );
  await db.query(
    `UPDATE usuario u SET area_id = a.id FROM persona p, area a
     WHERE u.id = p.id AND a.nombre = 'Área ' || ((p.n - 1) % ${AREAS} + 1)`,
  );
  await db.query(
    `UPDATE empresa SET aprobador_respaldo_id = (SELECT id FROM persona WHERE n = ${USUARIOS})
     WHERE id = $1`,
    [empresa],
  );

  const tipo = (
    await db.query<{ id: string }>(
      `INSERT INTO tipo_solicitud (empresa_id, nombre, flujo_actual)
       VALUES ($1, 'Compra de bienes', 1) RETURNING id`,
      [empresa],
    )
  ).rows[0].id;
  await db.query(
    `INSERT INTO tipo_version (empresa_id, tipo_id, numero, campos, adjuntos, fecha_creacion)
     VALUES ($1, $2, 1, $3::jsonb, '[]', now())`,
    [empresa, tipo, JSON.stringify(CAMPOS)],
  );
  await db.query(
    `INSERT INTO flujo_version (empresa_id, tipo_id, numero, etapas, fecha_creacion)
     VALUES ($1, $2, 1, $3::jsonb, now())`,
    [empresa, tipo, JSON.stringify(ETAPAS)],
  );

  // Historial ya aprobado, repartido en los últimos 90 días entre quienes no son jefes.
  await db.query(
    `CREATE TEMP TABLE historial ON COMMIT DROP AS
     SELECT s AS n, gen_random_uuid() AS id, p.id AS autor, u.area_id, a.jefe_id AS jefe,
            now() - (s || ' hours')::interval * 21 AS fecha,
            jsonb_build_object('monto', jsonb_build_object('monto', (s * 10) || '.00',
              'moneda', 'PEN', 'tipoCambio', null)) AS valores
     FROM generate_series(1, ${SOLICITUDES}) AS s
     JOIN persona p ON p.n = ${AREAS} + 1 + (s % (${USUARIOS} - ${AREAS}))
     JOIN usuario u ON u.id = p.id
     JOIN area a ON a.id = u.area_id`,
  );
  await db.query(
    `INSERT INTO solicitud (id, empresa_id, codigo, tipo_id, tipo_version, flujo_version,
                            solicitante_id, area_id, estado, asunto, valores, importe, moneda,
                            con_importes, ronda, etapa_actual, enviado, fecha_creacion,
                            fecha_envio, fecha_actualizacion)
     SELECT id, $1, 'SOL-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0'), $2, 1, 1,
            autor, area_id, 'Aprobada', 'Compra histórica ' || n, valores, n * 10, 'PEN', true, 1,
            1, jsonb_build_object('asunto', 'Compra histórica ' || n, 'valores', valores,
              'adjuntos', '[]'::jsonb), fecha, fecha, fecha
     FROM historial`,
    [empresa, tipo],
  );
  await db.query(
    `INSERT INTO etapa (empresa_id, solicitud_id, ronda, numero, definicion, estado, aprobadores,
                        asignados, origen, inicio, decidido_por, decidido_en)
     SELECT $1, id, 1, 1, $2::jsonb, 'Aprobada', ARRAY[jefe], ARRAY[jefe], 'jefe_area', fecha,
            jefe, fecha FROM historial`,
    [empresa, JSON.stringify(ETAPAS[0])],
  );
  await db.query(
    `INSERT INTO solicitud_evento (empresa_id, solicitud_id, tipo, usuario_id, fecha, ronda, etapa)
     SELECT $1, h.id, e.tipo, CASE WHEN e.tipo = 'aprobacion' THEN h.jefe ELSE h.autor END,
            h.fecha, e.ronda, e.etapa
     FROM historial h
     CROSS JOIN (VALUES ('creacion', 0, NULL::int), ('envio', 1, NULL), ('aprobacion', 1, 1))
       AS e (tipo, ronda, etapa)`,
    [empresa],
  );
  await db.query(
    `INSERT INTO correlativo (empresa_id, documento, anio, ultimo)
     VALUES ($1, 'solicitud', extract(year FROM now())::int, ${SOLICITUDES})`,
    [empresa],
  );
  await db.query('COMMIT');
}

async function sembrar(): Promise<void> {
  cargarArchivoEnv();
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Los datos de carga no se crean en producción.');
  }
  const secretos = new EnvSecretsProvider();
  await crearBase(secretos);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { migrar } = require('../scripts/migrate') as {
    migrar: (opciones: { database: string }) => Promise<void>;
  };
  await migrar({ database: BASE });

  const hash = await argon2.hash(secretos.obtener('SEED_PASSWORD'), { type: argon2.argon2id });
  const db = await conectar('nexus_migrator', secretos.obtener('DB_MIGRATOR_PASSWORD'), BASE);
  try {
    for (let numero = 1; numero <= EMPRESAS; numero += 1) await sembrarEmpresa(db, numero, hash);
    await db.query('ANALYZE');
    console.log(`${BASE}: ${EMPRESAS} empresas, ${EMPRESAS * USUARIOS} cuentas.`);
  } finally {
    await db.end();
  }
}

sembrar().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
