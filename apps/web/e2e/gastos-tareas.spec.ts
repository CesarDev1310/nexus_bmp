// R2, bloques 5 y 6: gasto (HU-031 y HU-062), tareas (HU-036) y reportes (HU-082 a HU-084 y HU-015).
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

test('un gasto se aprueba, genera una tarea, aparece en los reportes y se anula', async ({
  browser,
  page,
}, info) => {
  test.setTimeout(240_000);
  await anularDelegaciones('luis.rojas@andina.test');
  const marca = `${info.project.name} ${Date.now()}`;
  const asunto = `Gasto E2E ${marca}`;
  const titulo = `Tarea E2E ${marca}`;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

  // El tipo de la plataforma necesita un flujo antes de admitir envíos.
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await abrirTipo(page, 'Gasto administrativo');
  await expect(page.getByText('su formulario no se modifica')).toBeVisible();
  const activar = page.getByRole('button', { name: 'Activar flujo' });
  await expect(activar).toBeVisible();
  if ((await page.getByRole('group', { name: 'Etapa 1' }).count()) === 0) {
    await page.getByRole('button', { name: 'Agregar etapa a la ruta por defecto' }).click();
  }
  await activar.click();
  await expect(page.getByText('Flujo activado.')).toBeVisible();

  const ana = await otra(browser, 'ana.perez@andina.test');
  await ana.goto('/gastos');
  await revisarPantalla(ana);
  await ana.getByRole('button', { name: 'Nuevo gasto' }).click();
  await expect(ana.getByRole('heading', { name: /Borrador/ })).toBeVisible();
  await campo(ana, 'Asunto').fill(asunto);
  await ana.getByLabel('Fecha del gasto').fill(hoy);
  await lista(ana, 'Categoría').selectOption({ label: 'Operativos · Movilidad' });
  await lista(ana, 'Área').selectOption({ label: 'Operaciones' });
  await lista(ana, 'Centro de costo').selectOption({ label: 'CC-001 · Operación' });
  await campo(ana, 'Proveedor').fill(`Taxi ${marca}`);
  await campo(ana, 'Número de comprobante').fill(String(Date.now()));
  await campo(ana, 'Importe').fill('45.50');
  await campo(ana, 'Descripción').fill('Traslado a la oficina del cliente');
  await ana.getByLabel('Corresponde a').selectOption({ label: 'Comprobante' });
  await ana.getByLabel(/Agregar archivo/).setInputFiles({
    name: 'boleta.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% boleta de prueba\n'),
  });
  await expect(ana.getByText('Disponible')).toBeVisible({ timeout: 60_000 });
  await revisarPantalla(ana);
  await ana.getByRole('button', { name: 'Enviar', exact: true }).click();
  await confirmar(ana, 'Enviar');
  await expect(ana.getByTestId('estado')).toHaveText('En revisión');
  const direccion = ana.url();

  const luis = await otra(browser, 'luis.rojas@andina.test');
  await luis.goto(direccion);
  await luis.getByRole('button', { name: 'Aprobar' }).click();
  await confirmar(luis, 'Aprobar');
  await expect(luis.getByTestId('estado')).toHaveText('Aprobada');
  await revisarPantalla(luis);

  // La tarea nace desde el gasto y la completa su responsable.
  await luis.getByRole('link', { name: 'Crear una tarea sobre esta solicitud' }).click();
  await campo(luis, 'Título').fill(titulo);
  await lista(luis, 'Responsable').first().selectOption({ label: 'Ana Pérez' });
  await luis.getByLabel('Fecha límite').first().fill(hoy);
  await revisarPantalla(luis);
  await luis.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(luis.getByRole('heading', { name: titulo })).toBeVisible();
  await expect(luis.getByRole('link', { name: 'Ver la solicitud asociada' })).toBeVisible();

  await ana.goto('/tareas');
  await revisarPantalla(ana);
  await ana.getByRole('link', { name: titulo }).click();
  await ana.getByRole('button', { name: 'Iniciar' }).click();
  await expect(ana.getByTestId('estado')).toHaveText('En progreso');
  await ana.getByRole('button', { name: 'Completar' }).click();
  await expect(ana.getByTestId('estado')).toHaveText('Completada');
  await campo(ana, 'Nuevo comentario').fill('Listo, sin novedades');
  await ana.getByRole('button', { name: 'Comentar' }).click();
  await expect(ana.getByRole('listitem').filter({ hasText: 'sin novedades' })).toBeVisible();
  await revisarPantalla(ana);

  const felix = await otra(browser, 'felix.ramos@andina.test');
  await felix.goto('/categorias-gasto');
  await expect(felix.getByText('Movilidad')).toBeVisible();
  await revisarPantalla(felix);

  await felix.goto('/gastos');
  await campo(felix, 'Buscar por código, asunto o proveedor').fill(asunto);
  await felix.getByRole('button', { name: 'Filtrar' }).click();
  await expect(felix.getByRole('status').filter({ hasText: '1 resultado' })).toBeVisible();
  await revisarPantalla(felix);
  const csv = felix.waitForEvent('download');
  await felix.getByRole('button', { name: 'Exportar CSV' }).click();
  expect((await csv).suggestedFilename()).toBe('gastos.csv');

  await felix.goto('/reportes/gastos-y-compras');
  await expect(felix.getByTestId('gasto-total')).toContainText('PEN');
  await expect(felix.getByTestId('monto-emitido')).toContainText('PEN');
  await revisarPantalla(felix);

  await felix.goto('/reportes/compras');
  await expect(felix.getByRole('status').filter({ hasText: 'resultado' })).toBeVisible();
  await revisarPantalla(felix);

  await felix.goto(direccion);
  await felix.getByRole('button', { name: 'Anular gasto' }).click();
  await felix.getByRole('dialog').getByRole('textbox').fill('Comprobante registrado por error');
  await confirmar(felix, 'Anular gasto');
  await expect(felix.getByTestId('estado-gasto')).toHaveText('Anulado');
});
