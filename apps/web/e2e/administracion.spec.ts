// Configuración de empresa y plataforma, con el segundo factor obligatorio.
import { expect, type Page, test } from '@playwright/test';
import {
  cerrarSesion,
  codigo,
  ingresar,
  olvidarSegundoFactor,
  reiniciarLimites,
  revisarPantalla,
} from './soporte';

test.beforeEach(reiniciarLimites);

/** Primer ingreso de una cuenta que debe configurar su segundo factor. */
async function activarSegundoFactor(page: Page, correo: string): Promise<string> {
  await olvidarSegundoFactor(correo);
  await ingresar(page, correo);
  await page.getByRole('button', { name: 'Generar código QR' }).click();
  const secreto = (await page.getByTestId('secreto').textContent())?.trim() ?? '';
  await revisarPantalla(page);
  await page.getByRole('textbox', { name: 'Código de 6 dígitos' }).fill(codigo(secreto));
  await page.getByRole('button', { name: 'Activar' }).click();
  await page.getByRole('button', { name: 'Ya los guardé' }).click();
  return secreto;
}

async function recorrer(page: Page, pantallas: [string, string | RegExp][]): Promise<void> {
  for (const [ruta, titulo] of pantallas) {
    await page.goto(ruta);
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await revisarPantalla(page);
  }
}

test('el administrador configura un tipo de solicitud con su flujo', async ({ page }, info) => {
  test.setTimeout(150_000);
  const secreto = await activarSegundoFactor(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: /Hola, Segundo/ })).toBeVisible();

  await recorrer(page, [
    ['/configuracion', 'Configuración'],
    ['/configuracion/empresa', 'Empresa'],
    ['/configuracion/usuarios', 'Usuarios'],
    ['/configuracion/roles', 'Roles y permisos'],
    ['/configuracion/areas', 'Áreas'],
    ['/configuracion/cargos', 'Cargos'],
    ['/configuracion/tipos-solicitud', 'Tipos de solicitud'],
    ['/cuenta', 'Mi cuenta'],
  ]);

  await page.goto('/configuracion/usuarios');
  await page.getByRole('link', { name: 'Ana Pérez' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ana Pérez' })).toBeVisible();
  await revisarPantalla(page);

  const nombre = `Viáticos ${info.project.name} ${Date.now()}`;
  await page.goto('/configuracion/tipos-solicitud/nuevo');
  await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill(nombre);
  await page.getByRole('button', { name: 'Agregar campo' }).click();
  await page.getByRole('textbox', { name: 'Etiqueta' }).fill('Destino');
  await page.getByRole('button', { name: 'Guardar tipo' }).click();
  await expect(page.getByRole('status')).toHaveText('Tipo guardado.');
  await page.getByRole('button', { name: 'Agregar etapa' }).click();
  await page.getByRole('button', { name: 'Activar flujo' }).click();
  await expect(page.getByText('Flujo activado.')).toBeVisible();
  await revisarPantalla(page);
  // Se desactiva para no acumular tipos de prueba entre ejecuciones.
  await page.getByRole('checkbox', { name: 'Admite solicitudes nuevas' }).uncheck();
  await page.getByRole('button', { name: 'Guardar tipo' }).click();
  await expect(page.getByText('Tipo guardado.')).toBeVisible();

  await cerrarSesion(page);
  await ingresar(page, 'admin.a2@andina.test');
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
  await revisarPantalla(page);
  await page.getByRole('textbox', { name: 'Código' }).fill(codigo(secreto, 1));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByRole('heading', { name: /Hola, Segundo/ })).toBeVisible();
});

test('la plataforma administra empresas y superadministradores', async ({ page }) => {
  test.setTimeout(120_000);
  await activarSegundoFactor(page, 'super2@nexus.test');
  await expect(page.getByRole('heading', { level: 1, name: 'Empresas' })).toBeVisible();

  await recorrer(page, [
    ['/plataforma/empresas', 'Empresas'],
    ['/plataforma/superadministradores', 'Superadministradores'],
    ['/cuenta', 'Mi cuenta'],
  ]);

  await page.goto('/plataforma/empresas');
  await page.getByRole('button', { name: 'Nueva empresa' }).click();
  await revisarPantalla(page);
  await page.getByRole('button', { name: 'Registrar empresa' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('link', { name: 'Comercial Andina SAC' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Comercial Andina SAC' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administradores' })).toBeVisible();
  await revisarPantalla(page);

  // Un superadministrador no entra a las pantallas de una empresa.
  await page.goto('/solicitudes');
  await expect(page).toHaveURL(/\/plataforma\/empresas$/);
});
