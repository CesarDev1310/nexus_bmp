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
