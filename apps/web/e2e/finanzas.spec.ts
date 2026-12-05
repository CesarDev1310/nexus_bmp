// R3, bloques 4 y 7: rendición, presupuesto, documentos y tendencias (HU-032 a HU-035, HU-066).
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

const lista = (page: Page, nombre: string) =>
  page.getByRole('combobox', { name: nombre, exact: true });

async function otra(browser: Browser, correo: string): Promise<Page> {
  const pagina = await (await browser.newContext()).newPage();
  await ingresar(pagina, correo);
  await expect(pagina.getByRole('heading', { name: /Hola/ })).toBeVisible();
  return pagina;
}

test('una rendición se aprueba, el presupuesto la refleja y aparece en las tendencias', async ({
  browser,
  page,
}, info) => {
  test.setTimeout(300_000);
  await anularDelegaciones('luis.rojas@andina.test');
  const marca = `${info.project.name} ${Date.now()}`;
  const gasto = `Peaje ${marca}`;
  const rendicion = `Rendición ${marca}`;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await abrirTipo(page, 'Rendición de gastos');
  const activar = page.getByRole('button', { name: 'Activar flujo' });
  await expect(activar).toBeVisible();
  if ((await page.getByRole('group', { name: 'Etapa 1' }).count()) === 0) {
    await page.getByRole('button', { name: 'Agregar etapa a la ruta por defecto' }).click();
  }
  await activar.click();
  await expect(page.getByText('Flujo activado.')).toBeVisible();

  const ana = await otra(browser, 'ana.perez@andina.test');
  await ana.goto('/gastos');
  await ana.getByRole('button', { name: 'Nuevo gasto' }).click();
  await expect(ana.getByRole('heading', { name: /Borrador/ })).toBeVisible();
  await campo(ana, 'Asunto').fill(gasto);
  await ana.getByLabel('Fecha del gasto').fill(hoy);
  await lista(ana, 'Categoría').selectOption({ label: 'Operativos · Movilidad' });
  await lista(ana, 'Área').selectOption({ label: 'Operaciones' });
  await lista(ana, 'Centro de costo').selectOption({ label: 'CC-001 · Operación' });
  await campo(ana, 'Proveedor').fill(`Concesionaria ${marca}`);
  await campo(ana, 'Número de comprobante').fill(String(Date.now()));
  await campo(ana, 'Importe').fill('18.00');
  await campo(ana, 'Descripción').fill('Peaje de ida y vuelta');
  await ana.getByLabel('Corresponde a').selectOption({ label: 'Comprobante' });
  await ana.getByLabel(/Agregar archivo/).setInputFiles({
    name: 'ticket.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% ticket de prueba\n'),
  });
  await expect(ana.getByText('Disponible')).toBeVisible({ timeout: 60_000 });
  await ana.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(ana.getByText('Cambios guardados.')).toBeVisible();

  await ana.goto('/gastos');
  await ana.getByRole('button', { name: 'Nueva rendición' }).click();
  await expect(ana.getByRole('heading', { name: /Borrador/ })).toBeVisible();
  await campo(ana, 'Asunto').fill(rendicion);
  await campo(ana, 'Motivo').fill('Visita a la planta');
  await ana.getByRole('checkbox', { name: new RegExp(gasto) }).check();
  await expect(ana.getByTestId('total-rendicion')).toContainText('18.00');
  await revisarPantalla(ana);
  await ana.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(ana, 'Enviar');
  await expect(ana.getByTestId('estado')).toHaveText('En revisión');
  const direccion = ana.url();

  const luis = await otra(browser, 'luis.rojas@andina.test');
  await luis.goto(direccion);
  await expect(luis.getByRole('link', { name: new RegExp(gasto) })).toBeVisible();
  await revisarPantalla(luis);
  await luis.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(luis, 'Aprobar');
  await expect(luis.getByTestId('estado')).toHaveText('Aprobada');

  // Un mes distinto por ejecución: no puede haber dos presupuestos vigentes de la misma partida.
  const periodo = String(2030 + (Date.now() % 60));
  const felix = await otra(browser, 'felix.ramos@andina.test');
  await felix.goto('/presupuestos');
  await campo(felix, 'Periodo del presupuesto').fill(
    `${periodo}-${String(1 + (Date.now() % 12)).padStart(2, '0')}`,
  );
  await campo(felix, 'Monto en PEN').fill('1000.00');
  await lista(felix, 'Área del presupuesto').selectOption({ label: 'Operaciones' });
  await lista(felix, 'Categoría del presupuesto').selectOption({ label: 'Movilidad' });
  await felix.getByRole('button', { name: 'Crear presupuesto' }).click();
  await expect(felix.getByText('Presupuesto creado.')).toBeVisible();
  await revisarPantalla(felix);

  const maria = await otra(browser, 'maria.gomez@andina.test');
  await maria.goto('/presupuestos?estado=Borrador');
  await maria.getByRole('button', { name: 'Aprobar', exact: true }).first().click();
  await confirmar(maria, 'Aprobar presupuesto');
  await expect(maria.getByText('Presupuesto aprobado.')).toBeVisible();
  await maria.goto('/');
  await expect(maria.getByRole('heading', { name: 'Presupuestos' })).toBeVisible();
  await revisarPantalla(maria);

  await maria.goto('/reportes/tendencias');
  await expect(maria.getByRole('region', { name: 'Gasto aprobado' })).toBeVisible();
  await revisarPantalla(maria);
  const pdf = maria.waitForEvent('download');
  await maria.getByRole('button', { name: 'Descargar PDF' }).click();
  expect((await pdf).suggestedFilename()).toBe('tendencias.pdf');

  await maria.goto('/documentos');
  await expect(maria.getByRole('heading', { level: 1 })).toBeVisible();
  await maria.waitForLoadState('networkidle');
  await revisarPantalla(maria);
});
