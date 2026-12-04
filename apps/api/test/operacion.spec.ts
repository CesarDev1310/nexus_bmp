import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CorreoService, ProveedorCorreo } from '../src/modules/correo';
import { ProveedorSmtp } from '../src/modules/correo/infrastructure/proveedor.smtp';
import { MonitorService } from '../src/modules/operacion';
import { Almacen } from '../src/shared/almacen';
import {
  cargarConfiguracion,
  CONFIGURACION,
  type Configuracion,
} from '../src/shared/configuracion';
import { SalidaRegistro } from '../src/shared/registro';
import { EnvSecretsProvider } from '../src/shared/secretos';
import { TenantDb } from '../src/shared/base-de-datos';
import { sql } from 'kysely';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos } from './soporte/datos';
import type { CorreoFalso, RegistroEnMemoria } from './soporte/falsos';
import { clientePg } from './soporte/pg';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  // Otras pruebas dejan correos pendientes; aquí se parte de una bandeja vacía.
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const correoFalso = () => app.get<CorreoFalso>(ProveedorCorreo);

describe('HU-075 Monitoreo y observabilidad', () => {
  it('TC-026 registra con id de correlación y sin datos sensibles', async () => {
    const usuario = await datos.usuario(await datos.empresa());
    const cliente = new Cliente(app);
    const salida = app.get<RegistroEnMemoria>(SalidaRegistro);
    salida.lineas.length = 0;

    const ingreso = await cliente.login(usuario.correo);
    await cliente.get('/auth/sesion?buscar=1500.00');
    await new Promise((resolver) => setImmediate(resolver));

    const registros = salida.lineas.map((linea) => JSON.parse(linea) as Record<string, unknown>);
    expect(registros).toContainEqual(
      expect.objectContaining({
        correlacionId: ingreso.headers['x-correlation-id'],
        metodo: 'POST',
        ruta: '/api/v1/auth/login',
        estado: 200,
      }),
    );
    const todo = salida.lineas.join('\n');
    for (const sensible of [CLAVE, usuario.correo, '1500.00', ...Object.values(cliente.cookies)]) {
      expect(todo).not.toContain(sensible);
    }
  });

  it('TC-027 y TC-030 la salud es 200 con todo disponible', async () => {
    const respuesta = await new Cliente(app).get('/health');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      estado: 'ok',
      componentes: { baseDeDatos: 'ok', almacenamiento: 'ok' },
    });
  });

  it.each([
    ['DB_PORT', '1', { baseDeDatos: 'error', almacenamiento: 'ok' }],
    ['S3_ENDPOINT', 'http://127.0.0.1:1', { baseDeDatos: 'ok', almacenamiento: 'error' }],
  ])('TC-027 y TC-030 responde 503 si falla %s', async (variable, valor, componentes) => {
    const anterior = process.env[variable];
    process.env[variable] = valor;
    let averiada: NestExpressApplication | undefined;
    try {
      averiada = await crearApp(reloj);
      const respuesta = await new Cliente(averiada).get('/health');
      expect(respuesta.status).toBe(503);
      expect(respuesta.body).toEqual({ estado: 'error', componentes });
    } finally {
      if (anterior === undefined) delete process.env[variable];
      else process.env[variable] = anterior;
      await averiada?.close();
    }
  });

  it('TC-028 expone disponibilidad, p95, tasa de error y colas', async () => {
    const cliente = new Cliente(app);
    for (let n = 0; n < 100; n += 1) await cliente.get('/auth/sesion');
    const token = app.get<Configuracion>(CONFIGURACION).tokenMetricas;

    expect((await cliente.get('/operacion/metricas')).status).toBe(401);
    const { body, status } = await cliente
      .con('Authorization', `Bearer ${token}`)
      .get('/operacion/metricas');

    expect(status).toBe(200);
    expect(body.peticiones).toBeGreaterThanOrEqual(100);
    expect(body).toMatchObject({ tasaError: 0, disponibilidad: 1, errores5xx: 0 });
    expect(body.p95Ms).toBeGreaterThan(0);
    expect(body.colas.correo).toEqual({
      pendientes: expect.any(Number),
      fallidos: expect.any(Number),
    });
  });

  it('TC-029 genera una sola alerta al superar el umbral 5 minutos', async () => {
    const propio = new RelojFalso();
    propio.avanzar(86400);
    const otra = await crearApp(propio);
    try {
      const monitor = otra.get(MonitorService);
      for (let minuto = 0; minuto < 6; minuto += 1) {
        for (let n = 0; n < 200; n += 1) monitor.anotar(20, n < 5 ? 500 : 200);
        propio.avanzar(60);
        await monitor.evaluar();
      }
      const filas = await datos.sinEmpresa(`SELECT tipo FROM operacion.alerta WHERE fecha > $1`, [
        reloj.ahora(),
      ]);
      expect(filas).toEqual([{ tipo: 'errores_5xx' }]);
    } finally {
      await otra.close();
    }
  });
});

describe('HU-079 Servicio de correo', () => {
  const nuevo = (clave: string, destinatario: string) => ({
    claveEvento: clave,
    empresaId: null,
    operativo: false,
    destinatario,
    asunto: 'Aviso',
    texto: 'Texto con enlace de un solo uso',
  });

  const fila = async (clave: string) =>
    (
      await datos.sinEmpresa<{ estado: string; intentos: number; cuerpo: string | null }>(
        'SELECT estado, intentos, cuerpo FROM cola.correo WHERE clave_evento = $1',
        [clave],
      )
    )[0];

  afterEach(() => (correoFalso().caido = false));

  it('TC-037 reintenta 3 veces con espera creciente y registra el fallo', async () => {
    const correo = app.get(CorreoService);
    const clave = `INV-0001-${randomUUID()}`;
    await correo.encolarAparte(nuevo(clave, 'tc037@andina.test'));
    correoFalso().caido = true;
    const intentos = () => correoFalso().intentosPara('tc037@andina.test');

    await correo.procesarPendientes();
    for (const espera of [60, 300, 1800]) {
      reloj.avanzar(espera - 1);
      await correo.procesarPendientes();
      const hechos = intentos();
      reloj.avanzar(1);
      await correo.procesarPendientes();
      expect(intentos()).toBe(hechos + 1);
    }
    reloj.avanzar(86400);
    await correo.procesarPendientes();

    expect(intentos()).toBe(4);
    expect(await fila(clave)).toEqual({ estado: 'Fallido', intentos: 4, cuerpo: null });
  });

  it('TC-038 la misma clave de evento genera un solo correo', async () => {
    const correo = app.get(CorreoService);
    const clave = `SOL-2026-000001:por-aprobar:${randomUUID()}`;
    await correo.encolarAparte(nuevo(clave, 'tc038@andina.test'));
    await correo.encolarAparte(nuevo(clave, 'tc038@andina.test'));
    await Promise.all([correo.procesarPendientes(), correo.procesarPendientes()]);
    await correo.procesarPendientes();

    expect(correoFalso().para('tc038@andina.test')).toHaveLength(1);
    expect(await fila(clave)).toEqual({ estado: 'Enviado', intentos: 1, cuerpo: null });
  });

  it('TC-039 fuera de producción solo admite el simulador', () => {
    const entorno = { ...process.env, SMTP_HOST: 'smtp.proveedor-real.com' };
    expect(() => cargarConfiguracion(new EnvSecretsProvider(), entorno)).toThrow(/simulador/);
  });

  it('TC-039 un destinatario externo queda capturado en el simulador', async () => {
    const asunto = `Prueba ${randomUUID()}`;
    const smtp = new ProveedorSmtp(app.get<Configuracion>(CONFIGURACION));
    await smtp.enviar({ destinatario: 'persona@example.com', asunto, texto: 'hola' });

    const puerto = process.env.CORREO_WEB_PORT ?? '58025';
    const bandeja = (await (
      await fetch(`http://localhost:${puerto}/api/v1/messages?limit=50`)
    ).json()) as { messages: { Subject: string; To: { Address: string }[] }[] };
    expect(bandeja.messages.find((m) => m.Subject === asunto)?.To[0].Address).toBe(
      'persona@example.com',
    );
  });
});

describe('Conexiones a la base', () => {
  it('perder una conexión en medio de una transacción no tumba el proceso', async () => {
    const db = app.get(TenantDb);
    const otra = await clientePg('nexus_app');
    try {
      const transaccion = db.sinEmpresa(async (trx) => {
        const { rows } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(trx);
        await otra.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
        // El corte llega mientras no hay ninguna consulta en curso.
        await new Promise((resolver) => setTimeout(resolver, 300));
      });
      await expect(transaccion).rejects.toThrow();
      await expect(db.comprobar()).resolves.toBeUndefined();
    } finally {
      await otra.end();
    }
  });
});

describe('Almacenamiento privado', () => {
  it('guarda, lee y elimina', async () => {
    const almacen = app.get(Almacen);
    const clave = `empresa/${randomUUID()}/prueba/archivo.txt`;
    await almacen.guardar(clave, Buffer.from('contenido'), 'text/plain');

    const trozos: Buffer[] = [];
    for await (const trozo of await almacen.leer(clave)) trozos.push(trozo as Buffer);
    expect(Buffer.concat(trozos).toString()).toBe('contenido');

    await almacen.eliminar(clave);
    await expect(almacen.leer(clave)).rejects.toThrow();
  });
});

describe('HU-076 Escalado', () => {
  it('TC-035 una sesión iniciada en una instancia sirve en otra', async () => {
    const usuario = await datos.usuario(await datos.empresa());
    const primera = await crearApp(reloj);
    const cliente = new Cliente(primera);
    expect((await cliente.login(usuario.correo)).status).toBe(200);
    await primera.close();

    const segundo = new Cliente(app);
    segundo.cookies = cliente.cookies;
    expect((await segundo.get('/auth/sesion')).status).toBe(200);
  });
});
