// R4: pasarela de pagos (HU-071). La tarjeta se escribe en la página del proveedor simulado.
import { expect, test } from '@playwright/test';
import {
  activarSegundoFactor,
  prepararPlanPagable,
  reiniciarLimites,
  revisarPantalla,
} from './soporte';

test.beforeEach(reiniciarLimites);

const ADMIN = 'admin.a2@andina.test';

test('se paga la renovación en el proveedor, se guarda el método y se activa la renovación automática', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await prepararPlanPagable(ADMIN, 10);
  await activarSegundoFactor(page, ADMIN);
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();

  await page.goto('/mi-plan');
  const seccion = page.getByRole('region', { name: 'Pagos y renovación' });
  await expect(seccion).toContainText('PEN 100.00');
  await expect(seccion).toContainText('no se hace ningún cobro real');
  await revisarPantalla(page);

  await seccion.getByLabel(/Guardar la tarjeta/).check();
  await seccion.getByRole('button', { name: 'Pagar la renovación' }).click();

  // Página del proveedor: aquí se escribe la tarjeta, fuera de NEXUS.
  await expect(page).toHaveURL(/\/api\/v1\/pagos\/simulador\//);
  await expect(page.getByRole('heading', { name: /Pagar PEN 100.00/ })).toBeVisible();
  await page.getByRole('button', { name: /Pagar PEN 100.00/ }).click();

  await expect(page).toHaveURL(/\/mi-plan\?pago=ok$/);
  await expect(page.getByTestId('pago-ok')).toBeVisible();
  const pagos = page.getByRole('region', { name: 'Pagos y renovación' });
  await expect(pagos.getByRole('table', { name: 'Pagos del plan' })).toContainText('Pagado');
  await expect(pagos.getByTestId('metodo')).toHaveText('Tarjeta de prueba •••• 4242');
  await expect(pagos.getByTestId('motivo-pago')).toContainText('al día');
  await revisarPantalla(page);

  await pagos.getByLabel(/Renovar automáticamente/).check();
  await expect(page.getByText('Renovación automática activada.')).toBeVisible();
  await pagos.getByRole('button', { name: 'Quitar el método guardado' }).click();
  await expect(page.getByText('Se quitó el método guardado.')).toBeVisible();
  await expect(pagos.getByTestId('metodo')).toHaveCount(0);
});

test('un pago rechazado avisa y deja intentar de nuevo', async ({ page }) => {
  test.setTimeout(180_000);
  await prepararPlanPagable(ADMIN, 5);
  await activarSegundoFactor(page, ADMIN);
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();

  await page.goto('/mi-plan');
  await page.getByRole('button', { name: 'Pagar la renovación' }).click();
  await expect(page).toHaveURL(/\/api\/v1\/pagos\/simulador\//);
  await page.getByLabel('Número de tarjeta de prueba').fill('4000 0000 0000 0002');
  await page.getByRole('button', { name: /Pagar PEN 100.00/ }).click();

  await expect(page).toHaveURL(/\/mi-plan\?pago=fallido$/);
  await expect(page.getByTestId('pago-fallido')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Pagos del plan' })).toContainText('Fallido');
  // Nada se cobró: se puede intentar otra vez.
  await expect(page.getByRole('button', { name: 'Pagar la renovación' })).toBeVisible();
  await revisarPantalla(page);
});
