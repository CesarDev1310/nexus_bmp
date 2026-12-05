// R2, bloque 2: calendario laboral, rutas condicionales, delegación y preferencias de aviso.
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  activarSegundoFactor,
  anularDelegaciones,
  ingresar,
  reiniciarLimites,
  revisarPantalla,
} from './soporte';

test.beforeEach(reiniciarLimites);

const confirmar = (page: Page, accion: string) =>
  page.getByRole('dialog').getByRole('button', { name: accion, exact: true }).click();

async function otra(browser: Browser, correo: string): Promise<Page> {
  const pagina = await (await browser.newContext()).newPage();
  await ingresar(pagina, correo);
  await expect(pagina.getByRole('heading', { name: /Hola/ })).toBeVisible();
  return pagina;
}

/** Día `AAAA-MM-DD` en la zona de la empresa semilla. */
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

test('se delega la aprobación y el delegado decide en nombre del titular', async ({
  browser,
  page,
}, info) => {
  test.setTimeout(180_000);
  await anularDelegaciones('luis.rojas@andina.test');
  const asunto = `Delegada E2E ${info.project.name} ${Date.now()}`;

  await ingresar(page, 'luis.rojas@andina.test');
  await expect(page.getByRole('heading', { name: 'Hola, Luis Rojas' })).toBeVisible();
  await page.goto('/cuenta');
  await page.getByLabel('Delegar en').selectOption({ label: 'Rosa Quispe' });
  await page.getByLabel('Primer día').fill(hoy());
  await page.getByLabel('Último día').fill(hoy());
  await page.getByRole('button', { name: 'Delegar' }).click();
  await expect(page.getByText('Delegación registrada.')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar avisos' }).click();
  await expect(page.getByText('Preferencias guardadas.')).toBeVisible();
  await revisarPantalla(page);

  const ana = await otra(browser, 'ana.perez@andina.test');
  await ana.goto('/solicitudes/nueva');
  await ana.getByRole('button', { name: 'Crear solicitud de Compra de bienes' }).click();
  await ana.getByRole('textbox', { name: 'Asunto' }).fill(asunto);
  await ana.getByRole('textbox', { name: 'Importe', exact: true }).fill('120.00');
  await ana.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(ana, 'Enviar');
  await expect(ana.getByTestId('estado')).toHaveText('En revisión');
  await expect(ana.getByText('en nombre de Luis Rojas')).toBeVisible();

  const rosa = await otra(browser, 'rosa.quispe@andina.test');
  await rosa.goto(ana.url());
  await rosa.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(rosa, 'Aprobar');
  await expect(rosa.getByTestId('estado')).toHaveText('Aprobada');
  await expect(rosa.getByText('en nombre de Luis Rojas')).toBeVisible();
  await revisarPantalla(rosa);

  await page.goto('/cuenta');
  await page.getByRole('button', { name: 'Anular la delegación en Rosa Quispe' }).click();
  await confirmar(page, 'Anular');
  await expect(page.getByText('Delegación anulada.')).toBeVisible();
});

test('se configuran el calendario y una ruta condicional', async ({ page }, info) => {
  test.setTimeout(180_000);
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();

  await page.goto('/configuracion/calendario');
  await expect(page.getByRole('checkbox', { name: 'Lunes' })).toBeChecked();
  await page.getByRole('button', { name: 'Guardar calendario' }).click();
  await expect(page.getByText('Calendario guardado.')).toBeVisible();
  await revisarPantalla(page);

  await page.goto('/configuracion/tipos-solicitud/nuevo');
  await page
    .getByRole('textbox', { name: 'Nombre', exact: true })
    .fill(`Rutas ${info.project.name} ${Date.now()}`);
  await page.getByRole('button', { name: 'Agregar campo' }).click();
  await page.getByRole('textbox', { name: 'Etiqueta' }).fill('Motivo');
  await page.getByRole('button', { name: 'Guardar tipo' }).click();
  await expect(page.getByText('Tipo guardado.')).toBeVisible();

  await page.getByRole('button', { name: 'Agregar etapa a la ruta por defecto' }).click();
  await page.getByRole('button', { name: 'Agregar ruta condicional' }).click();
  await page.getByLabel('Importe desde').fill('1000');
  await page.getByRole('button', { name: 'Agregar etapa a la ruta 1' }).click();

  await page.getByLabel('Quién pediría').selectOption({ label: 'Ana Pérez' });
  await page.getByLabel('Importe', { exact: true }).fill('1500');
  await page.getByRole('button', { name: 'Simular' }).click();
  await expect(page.getByText('Luis Rojas')).not.toHaveCount(0);
  await expect(page.locator('app-flujo strong')).toHaveText('Ruta 1');
  await revisarPantalla(page);

  await page.getByRole('button', { name: 'Activar flujo' }).click();
  await expect(page.getByText('Flujo activado.')).toBeVisible();
  // Se desactiva para no acumular tipos de prueba entre ejecuciones.
  await page.getByRole('checkbox', { name: 'Admite solicitudes nuevas' }).uncheck();
  await page.getByRole('button', { name: 'Guardar tipo' }).click();
  await expect(page.getByText('Tipo guardado.')).toBeVisible();
});
