// R3, bloques 2 y 7: almacén, existencias, activos y su reporte (HU-028 a HU-030, HU-085).
import { expect, type Page, test } from '@playwright/test';
import { ingresar, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

const campo = (page: Page, nombre: string) =>
  page.getByRole('textbox', { name: nombre, exact: true });

const lista = (page: Page, nombre: string) =>
  page.getByRole('combobox', { name: nombre, exact: true });

test('el almacén registra existencias y activos y los ve en el reporte', async ({ page }, info) => {
  test.setTimeout(180_000);
  const marca = `${info.project.name} ${Date.now()}`;
  const sufijo = String(Date.now()).slice(-9);
  const almacen = `Almacén ${marca}`;
  const sku = `P-${sufijo}`;
  const producto = `Papel ${marca}`;
  const activo = `Laptop ${marca}`;

  await ingresar(page, 'hugo.torres@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  // Con alcance solo sobre sus gastos no hay presupuestos que mostrarle (HU-033).
  await expect(page.getByRole('heading', { name: 'Stock mínimo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Presupuestos' })).toHaveCount(0);
  await revisarPantalla(page);

  await page.goto('/inventario/almacenes');
  await campo(page, 'Código').fill(`A-${sufijo}`);
  await campo(page, 'Nombre').fill(almacen);
  await campo(page, 'Ubicaciones').fill('Estante 1\nEstante 2');
  await page.getByRole('button', { name: 'Crear almacén' }).click();
  await expect(page.getByText('Almacén creado.')).toBeVisible();
  await revisarPantalla(page);

  await page.goto('/inventario/productos');
  await campo(page, 'SKU').fill(sku);
  await campo(page, 'Nombre').fill(producto);
  await campo(page, 'Unidad').fill('und');
  await page.getByRole('button', { name: 'Crear producto' }).click();
  await expect(page.getByText('Producto creado.')).toBeVisible();
  await revisarPantalla(page);

  await page.goto('/inventario');
  await lista(page, 'Producto').selectOption({ label: `${sku} · ${producto}` });
  await lista(page, 'Almacén').selectOption({ label: almacen });
  await campo(page, 'Cantidad').fill('12');
  await campo(page, 'Motivo').fill('Carga inicial del almacén');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText('Movimiento registrado.')).toBeVisible();
  await campo(page, 'Buscar por SKU o nombre').fill(sku);
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('12');
  await revisarPantalla(page);

  await page.getByRole('link', { name: producto }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(producto);
  await page.waitForLoadState('networkidle');
  await revisarPantalla(page);

  await page.goto('/activos');
  await campo(page, 'Código').fill(`AC-${sufijo}`);
  await campo(page, 'Descripción').fill(activo);
  await page.getByRole('button', { name: 'Registrar activo' }).click();
  await expect(page.getByText('Activo registrado.')).toBeVisible();
  await revisarPantalla(page);
  await page.getByRole('link', { name: new RegExp(`AC-${sufijo}`) }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`AC-${sufijo}`);
  await page.waitForLoadState('networkidle');
  await revisarPantalla(page);

  await page.goto('/reportes/inventario');
  await expect(page.getByRole('heading', { name: 'Reporte de inventario' })).toBeVisible();
  for (const seccion of ['existencias', 'movimientos', 'activos']) {
    await lista(page, 'Ver').selectOption(seccion);
    await page.waitForLoadState('networkidle');
    await revisarPantalla(page);
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV' }).click();
    expect((await descarga).suggestedFilename()).toBe(`${seccion}.csv`);
  }
});
