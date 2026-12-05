// R3, bloque 6: credenciales (HU-048), API pública (HU-068), límites y registro (HU-069) y
// webhooks (HU-081).
import './entorno-pruebas';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { documentoOpenApi } from '../src/configurar-app';
import { FalloDeEnvio, TransporteWebhook } from '../src/modules/integraciones';
import { diaEn, sumarDias } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import {
  borrador,
  conectar,
  crearTipo,
  enviar,
  escenario,
  type Escenario,
  aprueba,
  trabajos,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;

beforeAll(async () => {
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
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const hoy = () => diaEn('America/Lima', reloj.ahora());

const credencial = (extra: object = {}) => ({
  nombre: 'ERP',
  alcances: ['tareas.consultar', 'tareas.crear'],
  limiteMinuto: 60,
  venceEl: sumarDias(hoy(), 90),
  ...extra,
});

async function crear(extra: object = {}): Promise<{ id: string; clave: string }> {
  const respuesta = await admin.post('/integraciones/credenciales', credencial(extra));
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body as { id: string; clave: string };
}

/** Una llamada de un sistema externo: sin cookies ni cabeceras propias de la web. */
const externo = (clave: string) => ({
  get: (ruta: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/publico${ruta}`)
      .set('Authorization', `Bearer ${clave}`),
  post: (ruta: string, cuerpo: object, idempotencia?: string) => {
    const peticion = request(app.getHttpServer())
      .post(`/api/v1/publico${ruta}`)
      .set('Authorization', `Bearer ${clave}`);
    if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
    return peticion.send(cuerpo);
  },
});

const tarea = (extra: object = {}) => ({
  titulo: 'Revisar pedido 41',
  prioridad: 'Alta',
  fechaLimite: sumarDias(hoy(), 3),
  responsableId: e.ana.id,
  ...extra,
});

const registro = async (consulta = '') =>
  (await admin.get(`/integraciones/registro${consulta}`)).body.elementos as {
    operacion: string;
    resultado: number | null;
    exito: boolean;
    error: string | null;
    origen: string;
  }[];

describe('HU-048 credenciales', () => {
  it('CA1: se muestra una sola vez y no se guarda', async () => {
    const { id, clave } = await crear();
    const lista = await admin.get('/integraciones/credenciales');
    expect(lista.body).toEqual([
      expect.objectContaining({ id, estado: 'Activa', terminacion: clave.slice(-4) }),
    ]);
    expect(JSON.stringify(lista.body)).not.toContain(clave);
    const filas = await datos.enEmpresa(e.empresaId, 'SELECT * FROM credencial_api');
    expect(JSON.stringify(filas)).not.toContain(clave.slice(-30));
    const eventos = await datos.eventos(e.empresaId, e.admin.id);
    expect(JSON.stringify(eventos)).toContain('credencial.creacion');
    expect(JSON.stringify(eventos)).not.toContain(clave.slice(-30));
  });

  it('CA2: alcance, vencimiento, rotación y revocación inmediata', async () => {
    const { id, clave } = await crear({ alcances: ['tareas.consultar'] });
    expect((await externo(clave).get('/tareas')).status).toBe(200);
    expect((await externo(clave).post('/tareas', tarea())).status).toBe(403);
    expect((await externo(clave).get('/solicitudes')).status).toBe(403);

    const rotada = await admin.post(`/integraciones/credenciales/${id}/rotacion`);
    expect(rotada.status).toBe(200);
    expect((await externo(clave).get('/tareas')).status).toBe(401);
    expect((await externo(rotada.body.clave).get('/tareas')).status).toBe(200);

    expect((await admin.post(`/integraciones/credenciales/${id}/revocacion`)).status).toBe(204);
    expect((await externo(rotada.body.clave).get('/tareas')).status).toBe(401);
    expect((await admin.post(`/integraciones/credenciales/${id}/rotacion`)).status).toBe(409);

    const corta = await crear({ nombre: 'Temporal', venceEl: hoy() });
    reloj.avanzar(86_400);
    expect((await externo(corta.clave).get('/tareas')).status).toBe(401);
    reloj.avanzar(-86_400);
  });

  it('CA2: valida lo que se concede, y solo lo gestiona quien administra', async () => {
    const lejana = await admin.post(
      '/integraciones/credenciales',
      credencial({ venceEl: sumarDias(hoy(), 400) }),
    );
    expect([lejana.status, lejana.body.campo]).toEqual([422, 'venceEl']);
    // El módulo de inventario no está habilitado en la empresa.
    const ajena = await admin.post(
      '/integraciones/credenciales',
      credencial({ alcances: ['inventario.consultar'] }),
    );
    expect([ajena.status, ajena.body.campo]).toEqual([422, 'alcances']);
    expect((await ana.post('/integraciones/credenciales', credencial())).status).toBe(403);
    expect((await ana.get('/integraciones/registro')).status).toBe(403);
    await crear();
    expect((await admin.post('/integraciones/credenciales', credencial())).status).toBe(409);
  });
});

describe('HU-068 API pública', () => {
  it('CA2: cada credencial ve y escribe solo en su empresa', async () => {
    const { clave } = await crear({
      alcances: ['tareas.consultar', 'tareas.crear', 'solicitudes.consultar'],
    });
    const tipoId = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    await enviar(ana, await borrador(ana, tipoId));

    const creada = await externo(clave).post('/tareas', tarea(), 'pedido-41');
    expect(creada.status).toBe(201);
    const repetida = await externo(clave).post('/tareas', tarea(), 'pedido-41');
    expect(repetida.body.id).toBe(creada.body.id);
    expect(
      (await externo(clave).post('/tareas', tarea({ titulo: 'Otra' }), 'pedido-41')).status,
    ).toBe(422);
    const tareas = (await externo(clave).get('/tareas')).body;
    expect(tareas.total).toBe(1);
    expect(tareas.elementos[0]).toMatchObject({
      titulo: 'Revisar pedido 41',
      responsable: { id: e.ana.id },
    });
    const solicitudes = (await externo(clave).get('/solicitudes')).body;
    expect(solicitudes.elementos).toEqual([
      expect.objectContaining({ asunto: 'Compra de útiles', estado: 'En revisión' }),
    ]);
    expect(solicitudes.elementos[0]).not.toHaveProperty('aprobadores');

    const otra = await escenario(datos);
    await datos.enEmpresa(
      otra.empresaId,
      `UPDATE empresa SET modulos = modulos || '{tareas}'::text[] WHERE id = $1`,
      [otra.empresaId],
    );
    const otroAdmin = await conectar(app, otra.admin);
    const suya = await otroAdmin.post('/integraciones/credenciales', credencial());
    expect((await externo(suya.body.clave).get('/tareas')).body.total).toBe(0);
    const ajeno = await externo(suya.body.clave).post('/tareas', tarea());
    expect(ajeno.status).toBeGreaterThanOrEqual(403);
    // La clave de otra empresa con el identificador cambiado no existe.
    const falsa = `nxk_${e.empresaId.replaceAll('-', '')}_${(suya.body.clave as string).slice(-43)}`;
    expect((await externo(falsa).get('/tareas')).status).toBe(401);
  });

  it('CA2: deja de valer si la empresa se suspende o quien la creó pierde el permiso', async () => {
    const { clave } = await crear();
    const estado = (valor: string) =>
      datos.enEmpresa(e.empresaId, 'UPDATE empresa SET estado = $2 WHERE id = $1', [
        e.empresaId,
        valor,
      ]);
    await estado('Suspendida');
    expect((await externo(clave).get('/tareas')).body.codigo).toBe('EMPRESA_SUSPENDIDA');
    await estado('Activa');
    await datos.enEmpresa(e.empresaId, 'DELETE FROM usuario_rol WHERE usuario_id = $1', [
      e.admin.id,
    ]);
    expect((await externo(clave).get('/tareas')).status).toBe(403);
  });

  it('CA2: la clave no sirve en la API de la web ni la sesión en la pública', async () => {
    const { clave } = await crear();
    const conClave = await request(app.getHttpServer())
      .get('/api/v1/tareas')
      .set('Authorization', `Bearer ${clave}`);
    expect(conClave.status).toBe(401);
    expect((await admin.get('/publico/tareas')).status).toBe(401);
  });

  it('CA1 y CA3: el contrato v1 está publicado y no pierde nada de lo comprometido', () => {
    const documento = documentoOpenApi(app);
    const contrato: Record<string, string[]> = {};
    for (const [ruta, metodos] of Object.entries(documento.paths)) {
      if (!ruta.includes('/publico/')) continue;
      contrato[ruta] = Object.keys(metodos).sort();
    }
    for (const [nombre, esquema] of Object.entries(documento.components?.schemas ?? {})) {
      if (!/Publica(Nueva)?Dto$/.test(nombre)) continue;
      contrato[nombre] = Object.keys((esquema as { properties: object }).properties).sort();
    }

    const archivo = resolve(__dirname, '../contratos/publico-v1.json');
    const comprometido = JSON.parse(readFileSync(archivo, 'utf8')) as typeof contrato;
    for (const [clave, elementos] of Object.entries(comprometido)) {
      expect({ [clave]: contrato[clave] ?? [] }).toEqual({
        [clave]: expect.arrayContaining(elementos),
      });
    }
  });
});

describe('HU-069 límites y registro', () => {
  it('CA1: el exceso devuelve 429 con Retry-After, por credencial', async () => {
    const { clave } = await crear({ limiteMinuto: 2 });
    const otra = await crear({ nombre: 'Otra', limiteMinuto: 2 });
    expect((await externo(clave).get('/tareas')).status).toBe(200);
    expect((await externo(clave).get('/tareas')).status).toBe(200);
    const exceso = await externo(clave).get('/tareas');
    expect(exceso.status).toBe(429);
    expect(exceso.headers['retry-after']).toBe('60');
    expect((await externo(otra.clave).get('/tareas')).status).toBe(200);
    reloj.avanzar(61);
    expect((await externo(clave).get('/tareas')).status).toBe(200);
  });

  it('CA2: registra operación, resultado y error, sin secretos, durante 90 días', async () => {
    const { clave } = await crear({ alcances: ['tareas.consultar'] });
    await externo(clave).get('/tareas?pagina=1');
    reloj.avanzar(1);
    await externo(clave).get('/solicitudes');

    const lineas = await registro();
    expect(lineas).toEqual([
      expect.objectContaining({
        operacion: 'GET /api/v1/publico/solicitudes',
        resultado: 403,
        exito: false,
        error: 'ACCESO_DENEGADO',
        origen: 'ERP',
      }),
      expect.objectContaining({
        operacion: 'GET /api/v1/publico/tareas',
        resultado: 200,
        exito: true,
        error: null,
      }),
    ]);
    expect(JSON.stringify(lineas)).not.toContain(clave.slice(-20));
    expect(await registro('?soloErrores=true')).toHaveLength(1);

    reloj.avanzar(91 * 86_400);
    await trabajos(app);
    admin = await conectar(app, e.admin);
    expect(await registro()).toHaveLength(0);
    const filas = await datos.enEmpresa(e.empresaId, 'SELECT 1 FROM log_integracion');
    expect(filas).toHaveLength(0);
    reloj.avanzar(-91 * 86_400);
  });
});

describe('HU-081 webhooks', () => {
  const webhook = (extra: object = {}) => ({
    nombre: 'n8n',
    url: 'https://hooks.ejemplo.com/webhook/abc123',
    eventos: ['tarea.creacion'],
    activo: true,
    ...extra,
  });

  interface Llamada {
    url: string;
    cabeceras: Record<string, string>;
    cuerpo: string;
  }

  function destino(respuestas: (number | Error)[] = []): Llamada[] {
    const llamadas: Llamada[] = [];
    jest
      .spyOn(app.get(TransporteWebhook, { strict: false }), 'enviar')
      .mockImplementation((url, cabeceras, cuerpo) => {
        llamadas.push({ url, cabeceras, cuerpo });
        const respuesta = respuestas.shift() ?? 200;
        return respuesta instanceof Error ? Promise.reject(respuesta) : Promise.resolve(respuesta);
      });
    return llamadas;
  }

  const nuevaTarea = () => admin.post('/tareas', tarea());

  const entregas = async () =>
    (await admin.get('/integraciones/entregas')).body.elementos as {
      estado: string;
      intentos: number;
    }[];

  it('CA1: firma con marca de tiempo e identifica el evento', async () => {
    const creado = await admin.post('/integraciones/webhooks', webhook());
    expect(creado.status).toBe(201);
    const llamadas = destino();
    const { body } = await nuevaTarea();
    await trabajos(app);
    await trabajos(app);

    expect(llamadas).toHaveLength(1);
    const [{ url, cabeceras, cuerpo }] = llamadas;
    expect(url).toBe('https://hooks.ejemplo.com/webhook/abc123');
    expect(cabeceras['X-Nexus-Evento']).toBe('tarea.creacion');
    expect(cabeceras['X-Nexus-Evento-Id']).toBe(`tarea:${body.id}:creacion:1`);
    const [, t, firma] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(cabeceras['X-Nexus-Firma'])!;
    expect(Number(t)).toBe(Math.floor(reloj.ahora().getTime() / 1000));
    expect(firma).toBe(
      createHmac('sha256', creado.body.secreto).update(`${t}.${cuerpo}`).digest('hex'),
    );
    expect(JSON.parse(cuerpo)).toMatchObject({
      id: `tarea:${body.id}:creacion:1`,
      tipo: 'tarea.creacion',
      datos: { id: body.id, estado: 'Pendiente' },
    });
    expect(cuerpo).not.toContain('Revisar pedido');
    expect((await entregas())[0]).toMatchObject({ estado: 'Entregada', intentos: 1 });

    const lista = await admin.get('/integraciones/webhooks');
    expect(JSON.stringify(lista.body)).not.toContain(creado.body.secreto);
    const guardado = await datos.enEmpresa<{ secreto: Buffer }>(
      e.empresaId,
      'SELECT secreto FROM webhook',
    );
    expect(guardado[0].secreto.toString()).not.toContain('whsec_');
  });

  it('CA1: reintenta con el mismo identificador y registra cada intento', async () => {
    await admin.post('/integraciones/webhooks', webhook());
    const llamadas = destino([500, new FalloDeEnvio('TIEMPO_AGOTADO')]);
    await nuevaTarea();
    await trabajos(app);
    expect((await entregas())[0]).toMatchObject({ estado: 'Pendiente', intentos: 1 });
    reloj.avanzar(61);
    await trabajos(app);
    reloj.avanzar(301);
    await trabajos(app);
    expect((await entregas())[0]).toMatchObject({ estado: 'Entregada', intentos: 3 });
    expect(new Set(llamadas.map((l) => l.cabeceras['X-Nexus-Evento-Id'])).size).toBe(1);
    expect((await registro()).map((l) => [l.resultado, l.error])).toEqual([
      [200, null],
      [null, 'TIEMPO_AGOTADO'],
      [500, 'RESPUESTA_NO_EXITOSA'],
    ]);
  });

  it('CA2: no admite destinos internos y no envía si se desactiva', async () => {
    for (const url of ['http://hooks.ejemplo.com', 'https://127.0.0.1/x', 'https://10.0.0.8']) {
      const rechazado = await admin.post('/integraciones/webhooks', webhook({ url }));
      expect([rechazado.status, rechazado.body.campo]).toEqual([422, 'url']);
    }
    const { body } = await admin.post('/integraciones/webhooks', webhook());
    const apagado = await admin.put(`/integraciones/webhooks/${body.id}`, {
      ...webhook({ activo: false }),
      version: 1,
    });
    expect(apagado.status).toBe(204);
    const llamadas = destino();
    await nuevaTarea();
    await trabajos(app);
    expect(llamadas).toHaveLength(0);
    expect((await ana.get('/integraciones/webhooks')).status).toBe(403);

    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/integraciones/webhooks')).body).toEqual([]);
    expect((await ajeno.post(`/integraciones/webhooks/${body.id}/secreto`)).status).toBe(404);
  });
});
