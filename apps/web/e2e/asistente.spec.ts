// R4: asistente de IA con permisos y fuentes (HU-044), registro (HU-072) y resúmenes y anomalías
// (HU-045). Corre con el proveedor simulado: no sale ningún dato de la máquina.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { activarSegundoFactor, ingresar, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

async function otra(browser: Browser, correo: string): Promise<Page> {
  const pagina = await (await browser.newContext()).newPage();
  await ingresar(pagina, correo);
  await expect(pagina.getByRole('heading', { name: /Hola/ })).toBeVisible();
  return pagina;
}

/** Un borrador de Ana con una palabra única, creado por la API con su propia sesión. */
async function borradorConMarca(pagina: Page, marca: string): Promise<string> {
  const tipos = await pagina.request.get('/api/v1/tipos-solicitud');
  const { elementos } = (await tipos.json()) as { elementos: { id: string; activo: boolean }[] };
  const tipo = elementos.find((t) => t.activo) ?? elementos[0];
  const creado = await pagina.request.post('/api/v1/solicitudes', {
    headers: { 'x-nexus-csrf': '1' },
    data: { tipoId: tipo.id, asunto: `Compra ${marca}`, valores: {} },
  });
  expect(creado.status()).toBe(201);
  return ((await creado.json()) as { id: string }).id;
}

test('quien administra habilita el asistente, se consulta con fuentes y auditoría ve el registro', async ({
  browser,
  page,
}, info) => {
  test.setTimeout(240_000);
  const marca = `zafiro${info.project.name.slice(0, 3)}${Date.now().toString(36)}`;

  // 1. Habilitar (HU-044: la empresa decide si sus datos llegan al asistente).
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await page.goto('/configuracion/asistente');
  await expect(page.getByRole('heading', { name: 'Asistente de IA' })).toBeVisible();
  const estado = page.getByTestId('estado');
  await expect(estado).toBeVisible();
  // El estado persiste entre ejecuciones: solo se habilita si hace falta.
  if ((await estado.textContent()) === 'deshabilitado') {
    await page.getByRole('button', { name: 'Habilitar el asistente' }).click();
  }
  await expect(estado).toHaveText('habilitado');
  await revisarPantalla(page);

  // 2. Ana consulta: sin datos, lo dice; con un registro suyo, lo cita con su enlace.
  const ana = await otra(browser, 'ana.perez@andina.test');
  const id = await borradorConMarca(ana, marca);
  await ana.goto('/asistente');
  await expect(ana.getByRole('heading', { name: 'Asistente' })).toBeVisible();
  await revisarPantalla(ana);

  await ana.getByLabel('Pregunta').fill('¿Qué sé de xyzvacio inexistente?');
  await ana.getByRole('button', { name: 'Preguntar' }).click();
  await expect(ana.getByText('No encontré información suficiente').first()).toBeVisible();

  await ana.getByLabel('Pregunta').fill(`¿En qué quedó la compra ${marca}?`);
  await ana.getByRole('button', { name: 'Preguntar' }).click();
  await expect(ana.getByTestId('respuesta').first()).toContainText(marca);
  const fuente = ana.getByRole('link', { name: new RegExp(marca) }).first();
  await expect(fuente).toHaveAttribute('href', `/solicitudes/${id}`);
  await revisarPantalla(ana);

  // 3. Resumen con enlace a la fuente, en el propio registro.
  await fuente.click();
  await expect(ana).toHaveURL(new RegExp(`/solicitudes/${id}$`));
  await ana.getByRole('button', { name: 'Resumir con IA' }).click();
  await expect(ana.getByTestId('resumen-ia')).toContainText(marca);
  await expect(ana.getByTestId('resumen-ia')).toContainText('revíselo');

  // 4. Quien no administra no puede habilitar ni ver el registro de consultas.
  await ana.goto('/configuracion/asistente');
  await expect(ana).not.toHaveURL(/configuracion\/asistente/);
  await ana.goto('/auditoria/ia');
  await expect(ana).not.toHaveURL(/auditoria\/ia/);

  // 5. Auditoría ve quién preguntó, con sus fuentes.
  await page.goto('/auditoria/ia');
  await expect(page.getByRole('heading', { name: 'Consultas al asistente de IA' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(marca);
  await revisarPantalla(page);
});

test('las anomalías se buscan y se revisan a pedido, y el criterio se explica', async ({
  page,
}) => {
  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();
  await page.goto('/reportes/anomalias');
  await expect(page.getByRole('heading', { name: 'Anomalías' })).toBeVisible();
  await expect(page.getByText('avisos informativos')).toBeVisible();
  await page.getByRole('button', { name: 'Buscar anomalías ahora' }).click();
  await expect(
    page.getByText(/No hay anomalías nuevas|Se encontraron|Se analizó hace pocos minutos/),
  ).toBeVisible();
  await revisarPantalla(page);
});
