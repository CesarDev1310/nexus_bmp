// Flujo principal de R1: borrador, adjunto, envío, observación, reenvío, aprobación y avisos.
// En el proyecto movil-360 cubre TC-096: revisar y aprobar desde 360 px.
import { expect, type Page, test } from '@playwright/test';
import { cerrarSesion, ingresar, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

const confirmar = (page: Page, accion: string) =>
  page.getByRole('dialog').getByRole('button', { name: accion, exact: true }).click();

const estado = (page: Page) => page.getByTestId('estado');

test('una solicitud llega de borrador a aprobada', async ({ browser, page }, info) => {
  test.setTimeout(150_000);
  const asunto = `Compra E2E ${info.project.name} ${Date.now()}`;

  await ingresar(page, 'ana.perez@andina.test');
  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();
  await page.goto('/solicitudes/nueva');
  await revisarPantalla(page);
  await page.getByRole('button', { name: 'Crear solicitud de Compra de bienes' }).click();
  await expect(page.getByRole('heading', { name: /Borrador/ })).toBeVisible();

  await page.getByRole('textbox', { name: 'Asunto' }).fill(asunto);
  await page.getByRole('textbox', { name: 'Importe', exact: true }).fill('250.00');
  await page.getByLabel('Corresponde a').selectOption({ label: 'Cotización' });
  await page.getByLabel(/Agregar archivo/).setInputFiles({
    name: 'cotizacion.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% cotizacion de prueba\n'),
  });
  // El antimalware corre en segundo plano: la pantalla se actualiza sola.
  await expect(page.getByText('Disponible')).toBeVisible({ timeout: 60_000 });
  // Lo escrito se conserva mientras la pantalla se refresca.
  await expect(page.getByRole('textbox', { name: 'Asunto' })).toHaveValue(asunto);
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar cotizacion.pdf' }).click();
  expect((await descarga).suggestedFilename()).toBe('cotizacion.pdf');
  await revisarPantalla(page);

  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(page, 'Enviar');
  await expect(estado(page)).toHaveText('En revisión');
  await expect(page.getByRole('heading', { name: /SOL-\d{4}-\d{6}/ })).toBeVisible();
  const direccion = page.url();

  const jefe = await browser.newContext();
  const luis = await jefe.newPage();
  await ingresar(luis, 'luis.rojas@andina.test');
  await expect(luis.getByRole('link', { name: /Por aprobar/ })).toBeVisible();
  await revisarPantalla(luis);
  await luis.goto('/solicitudes?bandeja=por_aprobar');
  await revisarPantalla(luis);
  await luis.getByRole('link', { name: new RegExp(asunto) }).click();
  await luis.getByRole('button', { name: 'Observar' }).click();
  // El motivo se anuncia arriba y junto al campo.
  await expect(luis.getByText('Escriba un comentario de al menos 10 caracteres.')).toHaveCount(2);
  await luis.getByRole('textbox', { name: 'Comentario' }).fill('Falta precisar el detalle');
  await luis.getByRole('button', { name: 'Observar' }).click();
  await confirmar(luis, 'Observar');
  await expect(estado(luis)).toHaveText('Observada');

  await page.reload();
  await expect(estado(page)).toHaveText('Observada');
  await page.getByRole('textbox', { name: 'Detalle' }).fill('Útiles de oficina');
  await page.getByRole('button', { name: 'Reenviar' }).click();
  await confirmar(page, 'Reenviar');
  await expect(estado(page)).toHaveText('En revisión');

  await luis.goto(direccion);
  await luis.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(luis, 'Aprobar');
  await expect(estado(luis)).toHaveText('Aprobada');
  await revisarPantalla(luis);
  await jefe.close();

  await page.reload();
  await expect(estado(page)).toHaveText('Aprobada');
  await page.goto('/notificaciones');
  await expect(page.getByText(/aprobada/i).first()).toBeVisible();
  await revisarPantalla(page);
  await page.getByRole('button', { name: 'Marcar todas como leídas' }).click();
  await expect(page.getByRole('link', { name: /Notificaciones.*ninguna sin leer/ })).toBeVisible();
  await cerrarSesion(page);
});

test('quien analiza filtra y exporta; quien colabora no', async ({ page }) => {
  await ingresar(page, 'rosa.quispe@andina.test');
  await expect(page.getByRole('heading', { name: /Hola, Rosa/ })).toBeVisible();
  await page.goto('/solicitudes?estado=Aprobada');
  await expect(page.getByRole('status').filter({ hasText: 'resultado' })).toBeVisible();
  await revisarPantalla(page);

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  expect((await descarga).suggestedFilename()).toBe('solicitudes.csv');
  await cerrarSesion(page);

  await ingresar(page, 'ana.perez@andina.test');
  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();
  await page.goto('/solicitudes');
  await expect(page.getByRole('status').filter({ hasText: 'resultado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toHaveCount(0);
  await page.goto('/configuracion/usuarios');
  await expect(page.getByRole('heading', { name: 'Sin acceso' })).toBeVisible();
});
