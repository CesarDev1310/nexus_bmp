// R3, bloques 5 y 6: automatizaciones, recordatorios e integraciones (HU-038, 048, 065, 069, 081).
import { expect, type Page, test } from '@playwright/test';
import { activarSegundoFactor, reiniciarLimites, revisarPantalla } from './soporte';

test.beforeEach(reiniciarLimites);

const confirmar = (page: Page, accion: string) =>
  page.getByRole('dialog').getByRole('button', { name: accion, exact: true }).click();

const seccion = (page: Page, nombre: string) => page.getByRole('region', { name: nombre });

test('el administrador configura reglas, recordatorios, credenciales y webhooks', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const marca = `${info.project.name} ${Date.now()}`;

  await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola/ })).toBeVisible();

  await page.goto('/configuracion/automatizaciones');
  const regla = seccion(page, 'Nueva regla');
  await regla.getByRole('textbox', { name: 'Nombre', exact: true }).fill(`Regla ${marca}`);
  await regla.getByRole('textbox', { name: 'Mensaje', exact: true }).fill('Revise la solicitud');
  await regla.getByLabel('A una persona').selectOption({ label: 'Ana Pérez' });
  await regla.getByRole('button', { name: 'Agregar condición' }).click();
  await regla.getByLabel('Valor 1').selectOption({ label: 'Cerrada' });
  await revisarPantalla(page);
  await regla.getByRole('button', { name: 'Guardar' }).click();
  // Se desactiva enseguida para que no actúe sobre las demás pruebas.
  await page.getByRole('button', { name: `Desactivar Regla ${marca}` }).click();
  await expect(page.getByRole('button', { name: `Activar Regla ${marca}` })).toBeVisible();
  await revisarPantalla(page);

  await page.goto('/configuracion/recordatorios');
  await expect(page.getByRole('group', { name: 'Solicitud por aprobar' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await revisarPantalla(page);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();

  await page.goto('/configuracion/integraciones');
  const credenciales = seccion(page, 'Credenciales de la API');
  await credenciales.getByRole('textbox', { name: 'Nombre' }).fill(`Clave ${marca}`);
  const vence = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA');
  await credenciales.getByLabel('Vence el').fill(vence);
  await credenciales.getByLabel('Consultar solicitudes').check();
  await credenciales.getByRole('button', { name: 'Crear credencial' }).click();
  await expect(credenciales.getByRole('textbox', { name: 'Clave de la API' })).toHaveValue(
    /.{20,}/,
  );
  await revisarPantalla(page);
  await credenciales.getByRole('button', { name: 'Ya la guardé' }).click();
  await credenciales.getByRole('button', { name: `Revocar Clave ${marca}` }).click();
  await confirmar(page, 'Revocar');
  await expect(credenciales.getByText('Credencial revocada.')).toBeVisible();

  // Dominio reservado para ejemplos y webhook inactivo: no se envía nada fuera.
  const webhooks = seccion(page, 'Webhooks');
  await webhooks.getByRole('textbox', { name: 'Nombre' }).fill(`Aviso ${marca}`);
  await webhooks.getByLabel('Dirección (https)').fill('https://hooks.example.com/aviso');
  await webhooks.getByLabel('Tarea creada').check();
  await webhooks.getByLabel('Activo', { exact: true }).uncheck();
  await webhooks.getByRole('button', { name: 'Guardar' }).click();
  await expect(webhooks.getByRole('textbox', { name: 'Secreto de firma' })).toHaveValue(/.{20,}/);
  await revisarPantalla(page);
});
