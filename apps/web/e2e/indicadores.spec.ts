// R2, bloque 3: filtros del panel (HU-016) e indicadores de aprobación (HU-043).
import { expect, test } from '@playwright/test';
import { abrirMenu, ingresar, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

test('el panel filtra, lleva los filtros al listado y muestra indicadores', async ({ page }) => {
  await ingresar(page, 'rosa.quispe@andina.test');
  await expect(page.getByRole('heading', { name: /Hola, Rosa/ })).toBeVisible();
  await expect(page.getByText(/Actualizado: /)).toBeVisible();

  const filtros = page.getByRole('search', { name: 'Filtros del panel' });
  await filtros.getByLabel('Desde').fill(hoy());
  await filtros.getByLabel('Estado').selectOption('Aprobada');
  await filtros.getByRole('button', { name: 'Aplicar' }).click();
  await expect(page).toHaveURL(/estado=Aprobada/);
  await expect(page.getByRole('link', { name: /^Rechazadas/ })).toHaveCount(0);
  const tarjeta = page.getByRole('link', { name: /^Aprobadas/ });
  await expect(tarjeta).toHaveAttribute('href', new RegExp(`desde=${hoy()}`));
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await revisarPantalla(page);

  const cifra = Number((await tarjeta.innerText()).replace(/\D/g, ''));
  await tarjeta.click();
  await expect(page).toHaveURL(/\/solicitudes\?/);
  await expect(page.getByRole('status').filter({ hasText: 'resultado' })).toHaveText(
    cifra === 1 ? '1 resultado' : `${cifra} resultados`,
  );

  await abrirMenu(page);
  await page.getByRole('link', { name: 'Indicadores' }).click();
  await expect(page.getByRole('heading', { name: 'Indicadores de aprobación' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Por aprobador' })).toBeVisible();
  await page.getByLabel('Desde').fill('2099-01-01');
  await page.getByRole('button', { name: 'Consultar' }).click();
  await expect(page.getByText('sin información').first()).toBeVisible();
  await revisarPantalla(page);
});
