// HU-001 de extremo a extremo con los datos semilla.
import { expect, type Page, test } from '@playwright/test';

const CLAVE = process.env['SEED_PASSWORD'] ?? 'Clave-Prueba-2026!';

async function ingresar(page: Page, correo: string, clave = CLAVE): Promise<void> {
  await page.goto('/ingresar');
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

async function sinDesbordeHorizontal(page: Page): Promise<void> {
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra).toBeLessThanOrEqual(0);
}

test('ingresa, ve su empresa y cierra sesión', async ({ page }) => {
  await ingresar(page, 'ana.perez@andina.test');

  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();
  await expect(page.getByText('Comercial Andina SAC')).toBeVisible();
  await sinDesbordeHorizontal(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/ingresar$/);
});

test('muestra el error sin borrar el correo escrito', async ({ page }) => {
  await ingresar(page, 'rosa.quispe@andina.test', 'Mala-000000000');

  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
  await expect(page.getByLabel('Correo')).toHaveValue('rosa.quispe@andina.test');
  await sinDesbordeHorizontal(page);
});

test('señala los campos obligatorios', async ({ page }) => {
  await page.goto('/ingresar');
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByText('Ingrese su correo.')).toBeVisible();
  await expect(page.getByText('Ingrese su contraseña.')).toBeVisible();
});

test('avisa antes de expirar y permite continuar', async ({ page }) => {
  // El plazo real se prueba en la API con reloj controlado; aquí se simula la respuesta.
  await page.route('**/api/v1/auth/sesion', async (ruta) => {
    const respuesta = await ruta.fetch();
    if (!respuesta.ok()) return ruta.fulfill({ response: respuesta });
    const sesion = (await respuesta.json()) as object;
    await ruta.fulfill({ response: respuesta, json: { ...sesion, expiraEnSegundos: 300 } });
  });
  await ingresar(page, 'luis.rojas@andina.test');
  await expect(page.getByRole('heading', { name: /Hola, Luis/ })).toBeVisible();
  await page.reload();

  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('Su sesión está por expirar');
  await sinDesbordeHorizontal(page);

  await aviso.getByRole('button', { name: 'Continuar' }).click();
  await expect(aviso).toBeHidden();
});
