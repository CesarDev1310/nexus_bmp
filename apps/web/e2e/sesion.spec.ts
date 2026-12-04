// HU-001 de extremo a extremo con los datos semilla.
import { expect, test } from '@playwright/test';
import {
  cerrarSesion,
  ingresar,
  reiniciarLimites,
  revisarPantalla,
  sinDesbordeHorizontal,
} from './soporte';

test.beforeEach(reiniciarLimites);

test('ingresa, ve su empresa y cierra sesión', async ({ page }) => {
  await ingresar(page, 'ana.perez@andina.test');

  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();
  await expect(page.getByText('Comercial Andina SAC')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Solicitudes' })).toBeVisible();
  await revisarPantalla(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();

  await cerrarSesion(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/ingresar$/);
});

test('muestra el error sin borrar el correo escrito', async ({ page }) => {
  // Un correo sin cuenta: con uno real, repetir la prueba terminaría bloqueándolo.
  await ingresar(page, 'sin.cuenta@andina.test', 'Mala-000000000');

  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
  await expect(page.getByLabel('Correo')).toHaveValue('sin.cuenta@andina.test');
  await revisarPantalla(page);
});

test('señala los campos obligatorios', async ({ page }) => {
  await page.goto('/ingresar');
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByText('Ingrese su correo.')).toBeVisible();
  await expect(page.getByText('Ingrese su contraseña.')).toBeVisible();
  await revisarPantalla(page);
});

test('las pantallas de contraseña no necesitan sesión', async ({ page }) => {
  await page.goto('/recuperar');
  await page.getByLabel('Correo').fill('nadie@andina.test');
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByRole('status')).toContainText('Si el correo corresponde');
  await revisarPantalla(page);

  await page.goto('/activar');
  await expect(page.getByRole('alert')).toContainText('El enlace está incompleto');
  await page.goto('/restablecer#token=inventado');
  await expect(page).toHaveURL(/\/restablecer$/);
  await revisarPantalla(page);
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
