// R2 y R3: solicitud de compra (HU-024), proveedor (HU-023), cotización (HU-026), orden (HU-025),
// recepción (HU-027), comprobantes y repositorio (HU-063) y centros de costo (HU-061).
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  abrirTipo,
  activarSegundoFactor,
  anularDelegaciones,
  ingresar,
  reiniciarLimites,
  revisarPantalla,
} from './soporte';

test.beforeEach(reiniciarLimites);

const confirmar = (page: Page, accion: string) =>
  page.getByRole('dialog').getByRole('button', { name: accion, exact: true }).click();

const campo = (page: Page, nombre: string) =>
  page.getByRole('textbox', { name: nombre, exact: true });

async function otra(browser: Browser, correo: string): Promise<Page> {
  const pagina = await (await browser.newContext()).newPage();
  await ingresar(pagina, correo);
  await expect(pagina.getByRole('heading', { name: /Hola/ })).toBeVisible();
  return pagina;
}

test('una compra va de la solicitud aprobada a la orden emitida con su comprobante', async ({
  browser,
  page,
}, info) => {
  test.setTimeout(240_000);
  await anularDelegaciones('luis.rojas@andina.test');
  const marca = `${info.project.name} ${Date.now()}`;
  const asunto = `Orden E2E ${marca}`;
  const razonSocial = `Proveedor ${marca}`;
  const comprobante = `Factura ${marca}`;

  // El tipo de la plataforma necesita un flujo antes de admitir envíos.
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await abrirTipo(page, 'Solicitud de compra');
  await expect(page.getByText('su formulario no se modifica')).toBeVisible();
  const activar = page.getByRole('button', { name: 'Activar flujo' });
  await expect(activar).toBeVisible();
  // Queda una sola etapa, sea cual sea el flujo que dejó una ejecución anterior.
  const sobrantes = page.getByRole('button', {
    name: /^Quitar etapa [2-5] de la ruta por defecto/,
  });
  for (let quedan = await sobrantes.count(); quedan > 0; quedan -= 1) {
    await sobrantes.first().click();
    await expect(sobrantes).toHaveCount(quedan - 1);
  }
  if ((await page.getByRole('group', { name: 'Etapa 1' }).count()) === 0) {
    await page.getByRole('button', { name: 'Agregar etapa a la ruta por defecto' }).click();
  }
  await activar.click();
  await expect(page.getByText('Flujo activado.')).toBeVisible();
  await revisarPantalla(page);
  await page.goto('/centros-costo');
  await expect(page.getByText('CC-001')).toBeVisible();
  await revisarPantalla(page);

  const ana = await otra(browser, 'ana.perez@andina.test');
  await ana.goto('/solicitudes/nueva');
  await ana.getByRole('button', { name: 'Crear solicitud de Solicitud de compra' }).click();
  await campo(ana, 'Asunto').fill(asunto);
  await ana.getByLabel('Centro de costo').selectOption({ label: 'CC-001 · Operación' });
  await campo(ana, 'Justificación').fill('Reposición del almacén de oficina');
  await campo(ana, 'Descripción').fill('Resma de papel');
  await campo(ana, 'Cantidad').fill('10');
  await campo(ana, 'Precio unitario').fill('10.00');
  await expect(ana.getByTestId('total-compra')).toHaveText('118.00');
  await revisarPantalla(ana);
  await ana.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(ana, 'Enviar');
  await expect(ana.getByTestId('estado')).toHaveText('En revisión');

  const luis = await otra(browser, 'luis.rojas@andina.test');
  await luis.goto(ana.url());
  await luis.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(luis, 'Aprobar');
  await expect(luis.getByTestId('estado')).toHaveText('Aprobada');
  await revisarPantalla(luis);

  const carla = await otra(browser, 'carla.vega@andina.test');
  await carla.goto('/proveedores');
  await campo(carla, 'Razón social').fill(razonSocial);
  await campo(carla, 'Identificador tributario').fill(String(Date.now()).slice(-11));
  await campo(carla, 'Rubro').fill('Útiles de oficina');
  await campo(carla, 'Persona de contacto').fill('Paula Ríos');
  await campo(carla, 'Correo de contacto').fill('ventas@proveedor.test');
  await campo(carla, 'Teléfono de contacto').fill('+51987654321');
  await campo(carla, 'Condiciones de pago').fill('Crédito a 30 días');
  await campo(carla, 'Número de cuenta').fill('002-193-001234567890');
  await carla.getByRole('button', { name: 'Guardar' }).click();
  await expect(carla.getByText('Proveedor guardado.')).toBeVisible();
  await campo(carla, 'Buscar por razón social o identificador').fill(razonSocial);
  await carla.getByRole('button', { name: 'Buscar' }).click();
  await expect(carla.getByRole('listitem').filter({ hasText: razonSocial })).toContainText(
    /Cuenta •+7890/,
  );
  await revisarPantalla(carla);

  await carla.goto('/ordenes-compra/cotizaciones');
  const compra = carla.getByLabel('Solicitud de compra aprobada');
  const aprobada = compra.locator('option', { hasText: asunto });
  await compra.selectOption((await aprobada.getAttribute('value')) ?? '');
  await carla.getByLabel('Pedir cotización a').selectOption({ label: razonSocial });
  await carla.getByRole('button', { name: 'Registrar pedido' }).click();
  await carla.getByRole('button', { name: 'Registrar respuesta' }).click();
  await campo(carla, 'Precio total').fill('118.00');
  await carla.getByRole('spinbutton', { name: 'Plazo en días' }).fill('5');
  await carla.getByLabel('Vigente hasta').fill('2030-12-31');
  await campo(carla, 'Condiciones').fill('Entrega en oficina');
  await revisarPantalla(carla);
  await carla.getByRole('button', { name: 'Guardar respuesta' }).click();
  await expect(carla.getByTestId('estado')).toHaveText('Recibida');
  await revisarPantalla(carla);

  await carla.goto('/ordenes-compra/nueva');
  const solicitud = carla.getByLabel('Solicitud de compra aprobada');
  const opcion = solicitud.locator('option', { hasText: asunto });
  await solicitud.selectOption((await opcion.getAttribute('value')) ?? '');
  await carla.getByLabel('Proveedor').selectOption({ label: razonSocial });
  await expect(carla.getByText('Total: PEN 118.00')).toBeVisible();
  await revisarPantalla(carla);
  await carla.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(carla.getByTestId('estado')).toHaveText('Borrador');
  await expect(carla.getByRole('heading', { name: /OC-\d{4}-\d{6}/ })).toBeVisible();
  const codigo = await carla.getByRole('heading', { level: 1 }).innerText();
  const orden = carla.url();
  await carla.getByRole('button', { name: 'Emitir orden' }).click();
  await confirmar(carla, 'Emitir');
  await expect(carla.getByTestId('estado')).toHaveText('Emitida');
  await expect(carla.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);

  const pdf = carla.waitForEvent('download');
  await carla.getByRole('button', { name: 'Descargar PDF' }).click();
  expect((await pdf).suggestedFilename()).toBe(`${codigo.trim()}.pdf`);

  await campo(carla, 'Nombre del documento').fill(comprobante);
  await campo(carla, 'Categoría del documento').fill('Comprobante');
  await carla.getByLabel(/Archivo \(hasta 10 MB\)/).setInputFiles({
    name: 'factura.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% factura de prueba\n'),
  });
  await carla.getByRole('button', { name: 'Cargar documento' }).click();
  await expect(carla.getByText('Documento guardado.')).toBeVisible();
  const descargar = carla.getByRole('button', {
    name: `Descargar la versión 1 de ${comprobante}`,
  });
  await expect(descargar).toBeVisible({ timeout: 60_000 });
  const archivo = carla.waitForEvent('download');
  await descargar.click();
  expect((await archivo).suggestedFilename()).toBe('factura.pdf');
  await revisarPantalla(carla);

  await carla.goto('/documentos');
  await campo(carla, 'Nombre').fill(comprobante);
  await carla.getByRole('button', { name: 'Buscar' }).click();
  await expect(carla.getByRole('listitem').filter({ hasText: comprobante }).first()).toBeVisible();
  await revisarPantalla(carla);

  await carla.goto(orden);
  await carla.getByRole('button', { name: 'Registrar recepción' }).click();
  await campo(carla, 'Cantidad recibida, línea 1').fill('10');
  await revisarPantalla(carla);
  await carla.getByRole('button', { name: 'Guardar recepción' }).click();
  await expect(carla.getByTestId('estado')).toHaveText('Recibida completa');

  await carla.goto('/ordenes-compra?estado=Recibida completa');
  await expect(carla.getByRole('link', { name: codigo.trim() })).toBeVisible();
  await revisarPantalla(carla);
});
