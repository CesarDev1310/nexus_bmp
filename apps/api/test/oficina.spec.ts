// R3, bloque 6: conectores con Microsoft 365 y Google Workspace (HU-049), contra un simulador.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { diaEn, sumarDias } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import { SimuladorOficina } from './soporte/simulador-oficina';
import { conectar, escenario, type Escenario, trabajos } from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let simulador: SimuladorOficina;

beforeAll(async () => {
  simulador = await SimuladorOficina.abrir();
  process.env.OFICINA_SIMULADOR_URL = simulador.url;
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET modulos = modulos || '{tareas}'::text[] WHERE id = $1`,
    [e.empresaId],
  );
  [admin, ana] = await Promise.all([e.admin, e.ana].map((u) => conectar(app, u)));
  simulador.limpiar();
});

afterAll(async () => {
  delete process.env.OFICINA_SIMULADOR_URL;
  await datos.cerrar();
  await app.close();
  await simulador.cerrar();
});

async function autorizar(proveedor: string, capacidades = { calendario: true, correo: false }) {
  const respuesta = await admin.post('/integraciones/oficina/autorizacion', {
    proveedor,
    ...capacidades,
  });
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([200, undefined]);
  return respuesta.body.url as string;
}

async function conectarOficina(
  proveedor: string,
  capacidades = { calendario: true, correo: false },
) {
  const vuelta = simulador.consentir(await autorizar(proveedor, capacidades));
  expect((await admin.post('/integraciones/oficina/retorno', vuelta)).status).toBe(204);
}

const conexion = async () =>
  ((await admin.get('/integraciones/oficina')).body as { conexion: object | null }).conexion;

async function tareaConPlazo(dias = 3): Promise<string> {
  const respuesta = await admin.post('/tareas', {
    titulo: 'Preparar inventario',
    prioridad: 'Media',
    fechaLimite: sumarDias(diaEn('America/Lima', reloj.ahora()), dias),
    responsableId: e.ana.id,
  });
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

describe('HU-049 conexión', () => {
  it('CA1: OAuth con PKCE y solo los permisos de lo elegido', async () => {
    const url = new URL(await autorizar('google'));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toContain('/configuracion/integraciones');
    expect(url.searchParams.get('scope')).toBe(
      'openid email https://www.googleapis.com/auth/calendar.events',
    );
    const deCorreo = new URL(await autorizar('microsoft', { calendario: false, correo: true }));
    expect(deCorreo.searchParams.get('scope')).toBe('openid email offline_access Mail.Send');
    const nada = await admin.post('/integraciones/oficina/autorizacion', {
      proveedor: 'google',
      calendario: false,
      correo: false,
    });
    expect(nada.status).toBe(422);
    expect((await ana.get('/integraciones/oficina')).status).toBe(403);
  });

  it('CA1: la autorización sirve una vez, y a quien la empezó', async () => {
    const vuelta = simulador.consentir(await autorizar('google'));
    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.post('/integraciones/oficina/retorno', vuelta)).status).toBe(422);
    expect((await admin.post('/integraciones/oficina/retorno', vuelta)).status).toBe(204);
    expect((await admin.post('/integraciones/oficina/retorno', vuelta)).status).toBe(422);
    expect(await conexion()).toMatchObject({
      proveedor: 'google',
      cuenta: 'agenda@empresa.test',
      calendario: true,
      correo: false,
    });
    expect((await ajeno.get('/integraciones/oficina')).body.conexion).toBeNull();
  });

  it('CA1: los tokens se guardan cifrados y desconectar los revoca', async () => {
    await conectarOficina('google');
    const [fila] = await datos.enEmpresa<{ tokens: Buffer }>(
      e.empresaId,
      'SELECT tokens FROM conexion_oficina',
    );
    expect(fila.tokens.toString()).not.toContain('refresco-');
    expect(JSON.stringify(await conexion())).not.toContain('refresco-');

    expect((await admin.delete('/integraciones/oficina')).status).toBe(204);
    const [revocacion] = simulador.de('POST', '/google/revocar');
    expect(revocacion.cuerpo).toContain('refresco-');
    expect(await conexion()).toBeNull();
    expect((await admin.delete('/integraciones/oficina')).status).toBe(404);
    const eventos = await datos.eventos(e.empresaId, e.admin.id);
    expect(JSON.stringify(eventos)).toContain('oficina.desconexion');
  });
});

describe('HU-049 CA2: calendario y correo', () => {
  it.each(['google', 'microsoft'])(
    '%s: crea, actualiza y quita el evento de una tarea',
    async (proveedor) => {
      await conectarOficina(proveedor);
      const id = await tareaConPlazo();
      await trabajos(app);
      await trabajos(app);
      const creados = simulador.de('POST', 'events');
      expect(creados).toHaveLength(1);
      expect(creados[0].cuerpo).toContain('Tarea: Preparar inventario');

      const { version } = (await admin.get(`/tareas/${id}`)).body;
      const editada = await admin.put(`/tareas/${id}`, {
        version,
        titulo: 'Preparar inventario anual',
        prioridad: 'Media',
        fechaLimite: sumarDias(diaEn('America/Lima', reloj.ahora()), 5),
        responsableId: e.ana.id,
      });
      expect(editada.status).toBe(204);
      await trabajos(app);
      expect(simulador.de('PATCH', 'events')).toHaveLength(1);

      const actual = (await admin.get(`/tareas/${id}`)).body;
      await admin.post(`/tareas/${id}/cancelar`, { version: actual.version });
      await trabajos(app);
      expect(simulador.de('DELETE', 'events')).toHaveLength(1);
    },
    90_000,
  );

  it('renueva el token vencido y reintenta lo que falló', async () => {
    await conectarOficina('microsoft');
    await tareaConPlazo();
    simulador.caido = true;
    await trabajos(app);
    expect(await conexion()).toMatchObject({ ultimoError: 'PROVEEDOR_RECHAZO' });

    simulador.caido = false;
    reloj.avanzar(7200);
    await trabajos(app);
    admin = await conectar(app, e.admin);
    expect(simulador.de('POST', '/token').at(-1)!.cuerpo).toContain('grant_type=refresh_token');
    expect(await conexion()).toMatchObject({ ultimoError: null });
    const registro = (await admin.get('/integraciones/registro')).body.elementos;
    expect(registro).toContainEqual(
      expect.objectContaining({ operacion: 'calendario: crear evento', exito: true }),
    );
    expect(registro).toContainEqual(
      expect.objectContaining({ operacion: 'microsoft: fallo', resultado: 500, exito: false }),
    );
  });

  it.each(['google', 'microsoft'])('%s: envía los avisos desde la cuenta', async (proveedor) => {
    await conectarOficina(proveedor, { calendario: false, correo: true });
    await tareaConPlazo();
    for (let vuelta = 0; vuelta < 3; vuelta++) await trabajos(app);

    const envios = simulador.de('POST', proveedor === 'google' ? 'messages/send' : 'sendMail');
    expect(envios.length).toBeGreaterThan(0);
    const mensaje =
      proveedor === 'google'
        ? Buffer.from(JSON.parse(envios[0].cuerpo).raw as string, 'base64url').toString()
        : envios[0].cuerpo;
    expect(mensaje).toContain(e.ana.correo);
    expect(simulador.de('POST', 'events')).toHaveLength(0);
  });
});
