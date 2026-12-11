import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { Client } from 'pg';
import { codigoTotp, desdeBase32, pasoDe } from '../../api/src/modules/identidad/domain/totp';

export const CLAVE = process.env['SEED_PASSWORD'] ?? 'Clave-Prueba-2026!';

export async function ingresar(page: Page, correo: string, clave = CLAVE): Promise<void> {
  await page.goto('/ingresar');
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

/** En pantallas angostas el menú está plegado. */
export async function abrirMenu(page: Page): Promise<void> {
  const boton = page.getByRole('button', { name: 'Menú' });
  if (await boton.isVisible()) await boton.click();
}

export async function cerrarSesion(page: Page): Promise<void> {
  await abrirMenu(page);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
}

export async function sinDesbordeHorizontal(page: Page): Promise<void> {
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra).toBeLessThanOrEqual(0);
}

/**
 * Abre un tipo de solicitud desde su lista. Los que dejan otras ejecuciones lo pueden empujar a
 * una página posterior.
 */
export async function abrirTipo(page: Page, nombre: string): Promise<void> {
  await page.goto('/configuracion/tipos-solicitud');
  const enlace = page.getByRole('link', { name: nombre, exact: true });
  const siguiente = page.getByRole('button', { name: 'Siguiente' });
  const lista = page.getByRole('main').getByRole('listitem');
  await expect(lista.first()).toBeVisible();
  while ((await enlace.count()) === 0 && (await siguiente.count()) > 0) {
    const primero = await lista.first().innerText();
    await siguiente.click();
    await expect(lista.first()).not.toHaveText(primero, { useInnerText: true });
  }
  await enlace.click();
}

/** TC-174: sin desbordes a 360 px y sin incumplimientos WCAG detectables automáticamente. */
export async function revisarPantalla(page: Page): Promise<void> {
  await sinDesbordeHorizontal(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => ({ regla: v.id, en: v.nodes.map((n) => n.target.join(' ')) })),
  ).toEqual([]);
}

async function comoMigrador<T>(accion: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({
    host: process.env['DB_HOST'] ?? 'localhost',
    port: Number(process.env['DB_PORT'] ?? 55432),
    database: process.env['DB_NAME'] ?? 'nexus',
    user: 'nexus_migrator',
    password: process.env['DB_MIGRATOR_PASSWORD'],
  });
  await db.connect();
  try {
    return await accion(db);
  } finally {
    await db.end();
  }
}

/**
 * Cada prueba empieza con el cupo completo: las cuentas semilla se repiten entre pruebas y
 * proyectos, y juntas superan las 100 peticiones por minuto (el límite lo prueba TC-173).
 */
export async function reiniciarLimites(): Promise<void> {
  await comoMigrador((db) => db.query('DELETE FROM identidad.peticion'));
}

/** Código del segundo factor; `desfase` evita repetir uno ya usado. */
export const codigo = (secreto: string, desfase = 0): string =>
  codigoTotp(desdeBase32(secreto), pasoDe(new Date()) + desfase);

/** Deja la cuenta semilla sin segundo factor, para poder repetir la prueba. */
export async function olvidarSegundoFactor(correo: string): Promise<void> {
  await comoMigrador(async (db) => {
    for (const tabla of ['codigo_recuperacion', 'factor_mfa']) {
      await db.query(
        `DELETE FROM identidad.${tabla} WHERE usuario_id =
           (SELECT usuario_id FROM identidad.cuenta WHERE correo = $1)`,
        [correo],
      );
    }
  });
}

/** Primer ingreso de una cuenta que debe configurar su segundo factor. */
export async function activarSegundoFactor(page: Page, correo: string): Promise<string> {
  await olvidarSegundoFactor(correo);
  await ingresar(page, correo);
  await page.getByRole('button', { name: 'Generar código QR' }).click();
  const secreto = (await page.getByTestId('secreto').textContent())?.trim() ?? '';
  await revisarPantalla(page);
  await page.getByRole('textbox', { name: 'Código de 6 dígitos' }).fill(codigo(secreto));
  await page.getByRole('button', { name: 'Activar' }).click();
  await page.getByRole('button', { name: 'Ya los guardé' }).click();
  return secreto;
}

/** Anula las delegaciones que una ejecución interrumpida pudo dejar en la cuenta semilla. */
export async function anularDelegaciones(correo: string): Promise<void> {
  await comoMigrador(async (db) => {
    const { rows } = await db.query<{ usuario_id: string; empresa_id: string }>(
      'SELECT usuario_id, empresa_id FROM identidad.cuenta WHERE correo = $1',
      [correo],
    );
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [rows[0].empresa_id]);
    await db.query(
      'UPDATE delegacion SET anulada_en = now() WHERE titular_id = $1 AND anulada_en IS NULL',
      [rows[0].usuario_id],
    );
    await db.query('COMMIT');
  });
}

/**
 * Deja a la empresa de la cuenta con un plan que tiene precio y una suscripción que vence en
 * `dias` días, para poder pagar su renovación (HU-071). Quita lo que haya de pruebas anteriores.
 */
export async function prepararPlanPagable(correo: string, dias: number): Promise<void> {
  await comoMigrador(async (db) => {
    const { rows } = await db.query<{ usuario_id: string; empresa_id: string }>(
      'SELECT usuario_id, empresa_id FROM identidad.cuenta WHERE correo = $1',
      [correo],
    );
    const { usuario_id: usuario, empresa_id: empresa } = rows[0];
    const nombre = 'Plan E2E con precio';
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresa]);
    // Con los módulos que la empresa ya tiene, para que el plan no le quite ninguno.
    await db.query(
      `INSERT INTO operacion.plan (id, nombre, modulos, activo, precio, moneda, meses, creado_por)
       SELECT gen_random_uuid(), $1, modulos, true, 100, 'PEN', 12, $3 FROM empresa WHERE id = $2
       ON CONFLICT (lower(nombre)) DO NOTHING`,
      [nombre, empresa, usuario],
    );
    await db.query(
      `UPDATE suscripcion SET situacion = 'Cancelada' WHERE situacion IS DISTINCT FROM 'Cancelada'`,
    );
    await db.query('DELETE FROM metodo_pago');
    await db.query(
      `INSERT INTO suscripcion (id, empresa_id, plan_id, plan, inicio, fin, creado_por)
       SELECT gen_random_uuid(), $1, id, nombre, current_date - 300, current_date + $2::int, $3
       FROM operacion.plan WHERE nombre = $4`,
      [empresa, dias, usuario, nombre],
    );
    await db.query('COMMIT');
  });
}
