// R2, bloque 1: suscripción, retención, auditoría, datos personales y cierre de solicitudes.
import { expect, type Page, test } from '@playwright/test';
import { activarSegundoFactor, ingresar, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

const confirmar = (page: Page, accion: string) =>
  page.getByRole('dialog').getByRole('button', { name: accion, exact: true }).click();

async function titulo(page: Page, ruta: string, nombre: string | RegExp): Promise<void> {
  await page.goto(ruta);
  await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test('la plataforma gestiona suscripción, entrega de datos y retención', async ({ page }) => {
  test.setTimeout(120_000);
  await activarSegundoFactor(page, 'super2@nexus.test');

  await titulo(page, '/plataforma/avisos', 'Avisos');
  await revisarPantalla(page);
  await titulo(page, '/plataforma/retencion', 'Retención de datos');
  await expect(page.getByLabel('Años de retención')).toHaveValue(/\d+/);
  await revisarPantalla(page);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('status')).toHaveText('Política guardada.');

  await titulo(page, '/plataforma/planes', 'Planes');
  if ((await page.getByRole('button', { name: 'Editar Plan de prueba' }).count()) === 0) {
    await page.getByLabel('Nombre').fill('Plan de prueba');
    for (const modulo of await page.getByRole('checkbox').all()) {
      if (await modulo.isEnabled()) await modulo.check();
    }
    await page.getByRole('button', { name: 'Crear plan' }).click();
    await expect(page.getByRole('status')).toHaveText('Plan creado.');
  }
  await revisarPantalla(page);
  await titulo(page, '/plataforma/consumo', 'Consumo por empresa');
  await expect(page.getByRole('cell', { name: /Comercial Andina SAC/ })).toBeVisible();
  await revisarPantalla(page);

  await page.goto('/plataforma/empresas');
  await page.getByRole('link', { name: 'Comercial Andina SAC' }).click();
  const suscripcion = page.locator('app-suscripcion');
  const cancelar = suscripcion.getByRole('button', { name: 'Cancelar suscripción' });
  const registrar = suscripcion.getByRole('button', { name: 'Registrar suscripción' });
  await expect(cancelar.or(registrar)).toBeVisible();
  // Una ejecución anterior interrumpida pudo dejar una vigente.
  if (await cancelar.isVisible()) {
    await cancelar.click();
    await confirmar(page, 'Cancelar');
  }
  await suscripcion
    .getByRole('combobox', { name: 'Plan', exact: true })
    .selectOption({ label: 'Plan de prueba' });
  await suscripcion.getByLabel('Inicio').fill('2026-01-01');
  await suscripcion.getByLabel('Fin').fill('2030-12-31');
  await registrar.click();
  // Las canceladas de ejecuciones anteriores quedan listadas aparte.
  await expect(suscripcion.locator('p', { hasText: 'Estado:' })).toContainText(
    '01/01/2026 a 31/12/2030 · Estado: Activa',
  );
  await revisarPantalla(page);
  await cancelar.click();
  await confirmar(page, 'Cancelar');
  await expect(registrar).toBeVisible();

  const entrega = page.locator('app-paquetes');
  await entrega.getByLabel('Correo que envió la solicitud').fill('otra@andina.test');
  await entrega.getByLabel('Solicitud recibida').fill('2026-01-05T09:00');
  await entrega.getByLabel('Llamada de confirmación').fill('2026-01-05T10:00');
  await entrega.getByRole('button', { name: 'Generar paquete' }).click();
  await confirmar(page, 'Generar');
  // El mensaje depende de los datos de contacto que tenga la empresa en desarrollo.
  await expect(entrega.getByRole('alert')).toBeVisible();
  await revisarPantalla(page);
});

test('la empresa consulta su plan y su consumo', async ({ page }) => {
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await titulo(page, '/mi-plan', 'Mi plan');
  await expect(page.getByRole('heading', { name: 'Consumo' })).toBeVisible();
  await revisarPantalla(page);
});

test('se cierra una solicitud y se audita el cambio posterior', async ({ browser, page }, info) => {
  test.setTimeout(180_000);
  const asunto = `Cierre E2E ${info.project.name} ${Date.now()}`;

  await ingresar(page, 'ana.perez@andina.test');
  await expect(page.getByRole('heading', { name: 'Hola, Ana Pérez' })).toBeVisible();
  await page.goto('/solicitudes/nueva');
  await page.getByRole('button', { name: 'Crear solicitud de Compra de bienes' }).click();
  await page.getByRole('textbox', { name: 'Asunto' }).fill(asunto);
  await page.getByRole('textbox', { name: 'Importe', exact: true }).fill('250.00');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(page, 'Enviar');
  await expect(page.getByTestId('estado')).toHaveText('En revisión');
  const direccion = page.url();

  const otra = async (correo: string) => {
    const contexto = await browser.newContext();
    const pagina = await contexto.newPage();
    await ingresar(pagina, correo);
    await expect(pagina.getByRole('heading', { name: /Hola/ })).toBeVisible();
    return pagina;
  };

  const luis = await otra('luis.rojas@andina.test');
  await luis.goto(direccion);
  await luis.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(luis, 'Aprobar');
  await expect(luis.getByTestId('estado')).toHaveText('Aprobada');

  const rosa = await otra('rosa.quispe@andina.test');
  await rosa.goto(direccion);
  await rosa.getByRole('button', { name: 'Cerrar solicitud' }).click();
  await confirmar(rosa, 'Cerrar solicitud');
  await expect(rosa.getByTestId('estado')).toHaveText('Cerrada');
  await revisarPantalla(rosa);

  const contexto = await browser.newContext();
  const admin = await contexto.newPage();
  await activarSegundoFactor(admin, 'admin.a2@andina.test');
  await expect(admin.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await admin.goto(direccion);
  await admin.getByRole('button', { name: 'Modificar solicitud cerrada' }).click();
  await admin.getByRole('textbox', { name: 'Asunto' }).fill(`${asunto} (corregida)`);
  await admin.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(admin.getByText('Este campo es obligatorio.').first()).toBeVisible();
  await admin.getByRole('textbox', { name: 'Motivo del cambio' }).fill('Se corrige el asunto');
  await revisarPantalla(admin);
  await admin.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(admin.getByRole('status').first()).toHaveText('Cambios registrados.');
  await expect(admin.getByText('Se corrige el asunto')).toBeVisible();

  await titulo(admin, '/auditoria', 'Auditoría');
  await admin.getByLabel('Acción').selectOption({ label: 'Solicitud cerrada modificada' });
  await admin.getByRole('button', { name: 'Filtrar' }).click();
  await admin.getByText('Ver detalle').first().click();
  await expect(admin.getByText(`${asunto} (corregida)`)).toBeVisible();
  await revisarPantalla(admin);
  const descarga = admin.waitForEvent('download');
  await admin.getByRole('button', { name: 'Exportar CSV' }).click();
  expect((await descarga).suggestedFilename()).toBe('auditoria.csv');

  await admin.goto('/configuracion/usuarios');
  await admin.getByRole('link', { name: 'Ana Pérez' }).click();
  await admin.getByRole('button', { name: 'Ver actividad' }).click();
  await expect(admin.getByText('Solicitud enviada').first()).toBeVisible();
  const datos = admin.waitForEvent('download');
  await admin.getByRole('button', { name: 'Descargar sus datos (CSV)' }).click();
  expect((await datos).suggestedFilename()).toBe('datos-personales.csv');
  await revisarPantalla(admin);
});
