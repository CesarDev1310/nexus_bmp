// HU-071 Pasarela de pagos: tarjeta fuera de NEXUS, webhooks firmados e idempotentes,
// reintentos y suspensión tras 15 días de gracia.
import './entorno-pruebas';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasarelaPagos } from '../src/modules/administracion/application/pasarela-pagos';
import { PasarelaSimulada } from '../src/modules/administracion/infrastructure/pasarela-simulada';
import { MODULOS } from '../src/modules/empresas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import { ingresarConMfa } from './soporte/identidad';
import { conectar, escenario, type Escenario, trabajos } from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let superadmin: { id: string; correo: string; secreto: Buffer };
let pasarela: PasarelaSimulada;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  superadmin = await datos.superadmin();
  pasarela = app.get<PasarelaSimulada>(PasarelaPagos);
});

beforeEach(() => reloj.avanzar(61));

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const DIA = 86_400_000;
const dia = (desfase = 0): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(
    new Date(reloj.ahora().getTime() + desfase * DIA),
  );

async function comoSuper(): Promise<Cliente> {
  const cliente = new Cliente(app);
  await ingresarConMfa(cliente, superadmin.correo, superadmin.secreto, reloj);
  return cliente;
}

/** Empresa con plan de 100 PEN por 12 meses y suscripción que vence en `vence` días. */
async function conSuscripcion(vence: number): Promise<{ e: Escenario; admin: Cliente }> {
  const superior = await comoSuper();
  const plan = await superior.post('/plataforma/planes', {
    nombre: `Plan ${randomUUID().slice(0, 8)}`,
    maxUsuarios: null,
    maxAlmacenamientoMb: null,
    modulos: [...MODULOS],
    activo: true,
    precio: 100,
    moneda: 'PEN',
    meses: 12,
  });
  expect(plan.status).toBe(201);
  const e = await escenario(datos);
  const alta = await superior.post(`/plataforma/empresas/${e.empresaId}/suscripciones`, {
    planId: plan.body.id,
    inicio: dia(vence - 365),
    fin: dia(vence),
  });
  expect(alta.status).toBe(201);
  return { e, admin: await conectar(app, e.admin) };
}

const finDe = async (empresaId: string): Promise<string> =>
  (
    await datos.enEmpresa<{ fin: string }>(
      empresaId,
      `SELECT to_char(fin, 'YYYY-MM-DD') AS fin FROM suscripcion ORDER BY fecha_creacion DESC LIMIT 1`,
    )
  )[0].fin;

const sesionDe = (urlPago: string): string => urlPago.split('/').pop() as string;

/** La persona escribe la tarjeta en la página del proveedor, no en NEXUS. */
async function pagarEnElProveedor(urlPago: string, tarjeta: string) {
  return request(app.getHttpServer())
    .post(urlPago)
    .type('form')
    .send({ tarjeta })
    .set('X-Forwarded-For', '203.0.113.7');
}

function webhook(cuerpo: Buffer, firma: string | undefined) {
  const peticion = request(app.getHttpServer())
    .post('/api/v1/pagos/webhooks/simulado')
    .set('Content-Type', 'application/json')
    .set('X-Forwarded-For', '203.0.113.9');
  if (firma) peticion.set('x-nexus-firma', firma);
  // Texto, no Buffer: supertest serializaría el Buffer como JSON y cambiaría los bytes firmados.
  return peticion.send(cuerpo.toString('utf8'));
}

const eventoExitoso = (sesionExterna: string, etiqueta = 'Tarjeta de prueba •••• 4242') =>
  pasarela.emitir(
    {
      tipo: 'pago.exitoso',
      sesionExterna,
      metodo: { referencia: 'sim_ok_prueba', etiqueta },
      error: null,
    },
    reloj.ahora(),
  );

describe('HU-071 CA1: la tarjeta se captura en el proveedor', () => {
  it('abre la página del proveedor, paga y renueva la suscripción sin guardar la tarjeta', async () => {
    const { e, admin } = await conSuscripcion(20);
    const antes = await finDe(e.empresaId);

    const estado = await admin.get('/empresa/plan/pagos');
    expect(estado.body).toMatchObject({
      disponible: true,
      demostracion: true,
      puedePagar: true,
      precio: { monto: 100, moneda: 'PEN', meses: 12 },
      suscripcion: { estado: 'Por vencer', fin: antes },
    });

    const inicio = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    expect(inicio.status).toBe(201);
    // La tarjeta se escribe en una página del proveedor: la URL no es de la API de negocio.
    expect(inicio.body.urlPago).toContain('/pagos/simulador/');

    const pagina = await request(app.getHttpServer()).get(inicio.body.urlPago);
    expect(pagina.status).toBe(200);
    expect(pagina.text).toContain('Pasarela de demostración');

    const pago = await pagarEnElProveedor(inicio.body.urlPago, '4242 4242 4242 4242');
    expect(pago.status).toBe(303);
    expect(pago.headers.location).toContain('pago=ok');

    const despues = await finDe(e.empresaId);
    expect(despues > antes).toBe(true);
    expect(new Date(`${despues}T00:00:00Z`).getUTCFullYear()).toBe(
      new Date(`${antes}T00:00:00Z`).getUTCFullYear() + 1,
    );

    // Ninguna tabla de la empresa guarda el número ni sus dígitos.
    for (const tabla of ['pago', 'metodo_pago', 'auditoria_evento', 'notificacion']) {
      const filas = await datos.enEmpresa(
        e.empresaId,
        `SELECT to_jsonb(t)::text AS t FROM ${tabla} t`,
      );
      expect(JSON.stringify(filas)).not.toMatch(/4242[ -]?4242|4000[ -]?0000/);
    }
    expect((await admin.get('/empresa/plan/pagos')).body.pagos[0]).toMatchObject({
      estado: 'pagado',
      monto: 100,
      origen: 'manual',
    });
  });

  it('solo guarda la referencia del proveedor cuando se pide, con su etiqueta', async () => {
    const { e, admin } = await conSuscripcion(10);
    const inicio = await admin.post('/empresa/plan/pagos', { guardarMetodo: true });
    await pagarEnElProveedor(inicio.body.urlPago, '4242424242424242');
    const filas = await datos.enEmpresa<{ referencia: string; etiqueta: string }>(
      e.empresaId,
      'SELECT referencia, etiqueta FROM metodo_pago',
    );
    expect(filas).toHaveLength(1);
    expect(filas[0].etiqueta).toBe('Tarjeta de prueba •••• 4242');
    expect(filas[0].referencia).toMatch(/^sim_ok_/);
    expect((await admin.get('/empresa/plan/pagos')).body.metodo.etiqueta).toBe(
      'Tarjeta de prueba •••• 4242',
    );
  });

  it('no deja pagar lo que ya está al día ni a quien no administra', async () => {
    const { e, admin } = await conSuscripcion(200);
    const alDia = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    expect([alDia.status, alDia.body.codigo]).toEqual([409, 'PAGO_NO_DISPONIBLE']);
    expect((await admin.get('/empresa/plan/pagos')).body).toMatchObject({
      puedePagar: false,
      motivo: expect.stringContaining('al día'),
    });
    const ana = await conectar(app, e.ana);
    expect((await ana.post('/empresa/plan/pagos', { guardarMetodo: false })).status).toBe(403);
    expect((await ana.get('/empresa/plan/pagos')).status).toBe(403);
  });

  it('un plan sin precio no se paga en línea', async () => {
    const superior = await comoSuper();
    const plan = await superior.post('/plataforma/planes', {
      nombre: `Sin precio ${randomUUID().slice(0, 8)}`,
      maxUsuarios: null,
      maxAlmacenamientoMb: null,
      modulos: [...MODULOS],
      activo: true,
    });
    const e = await escenario(datos);
    await superior.post(`/plataforma/empresas/${e.empresaId}/suscripciones`, {
      planId: plan.body.id,
      inicio: dia(-340),
      fin: dia(10),
    });
    const admin = await conectar(app, e.admin);
    const respuesta = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'PAGO_NO_DISPONIBLE']);
  });

  it('el precio y la moneda se indican juntos', async () => {
    const superior = await comoSuper();
    const rechazo = await superior.post('/plataforma/planes', {
      nombre: `Mal ${randomUUID().slice(0, 8)}`,
      maxUsuarios: null,
      maxAlmacenamientoMb: null,
      modulos: [...MODULOS],
      activo: true,
      precio: 50,
      moneda: null,
    });
    expect([rechazo.status, rechazo.body.campo]).toEqual([422, 'precio']);
  });
});

describe('HU-071 CA2: webhooks verificados e idempotentes', () => {
  async function pagoPendiente(vence = 15) {
    const contexto = await conSuscripcion(vence);
    const inicio = await contexto.admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    return { ...contexto, sesion: sesionDe(inicio.body.urlPago) };
  }

  it('rechaza un evento sin firma, con firma ajena, alterado o repetido fuera de tiempo', async () => {
    const { e, sesion } = await pagoPendiente();
    const antes = await finDe(e.empresaId);
    const { cuerpo, firma } = eventoExitoso(sesion);

    expect((await webhook(cuerpo, undefined)).status).toBe(400);
    expect((await webhook(cuerpo, 't=1,v1=00')).status).toBe(400);
    const alterado = Buffer.from(cuerpo.toString().replace('pago.exitoso', 'pago.exitoso '));
    expect((await webhook(alterado, firma)).status).toBe(400);

    // Una firma correcta pero vieja (más de 5 minutos) no vale: es una repetición.
    const vieja = pasarela.cabecera(cuerpo, new Date(reloj.ahora().getTime() - 6 * 60_000));
    const rechazo = await webhook(cuerpo, vieja);
    expect([rechazo.status, rechazo.body.codigo]).toEqual([400, 'FIRMA_INVALIDA']);

    expect(await finDe(e.empresaId)).toBe(antes);
    const auditoria = await datos.sinEmpresa<{ n: string }>(
      `SELECT count(*) AS n FROM auditoria_plataforma WHERE accion = 'pago.webhook_rechazado'`,
    );
    expect(Number(auditoria[0].n)).toBeGreaterThanOrEqual(4);
  });

  it('procesa un evento una sola vez aunque llegue repetido', async () => {
    const { e, sesion } = await pagoPendiente();
    const antes = await finDe(e.empresaId);
    const { cuerpo, firma } = eventoExitoso(sesion);

    const primero = await webhook(cuerpo, firma);
    expect([primero.status, primero.body.resultado]).toEqual([200, 'procesado']);
    const despues = await finDe(e.empresaId);
    expect(despues > antes).toBe(true);

    const repetido = await webhook(cuerpo, firma);
    expect([repetido.status, repetido.body.resultado]).toEqual([200, 'duplicado']);
    expect(await finDe(e.empresaId)).toBe(despues);
  });

  it('procesa una sola vez cuando el mismo evento llega a la vez', async () => {
    const { e, sesion } = await pagoPendiente();
    const antes = await finDe(e.empresaId);
    const { cuerpo, firma } = eventoExitoso(sesion);

    const respuestas = await Promise.all(Array.from({ length: 6 }, () => webhook(cuerpo, firma)));
    const resultados = respuestas.map((r) => r.body.resultado as string).sort();
    expect(resultados.filter((r) => r === 'procesado')).toHaveLength(1);
    expect(resultados.filter((r) => r === 'duplicado')).toHaveLength(5);

    const renovaciones = await datos.enEmpresa<{ n: string }>(
      e.empresaId,
      `SELECT count(*) AS n FROM suscripcion_historial WHERE accion = 'renovacion'`,
    );
    expect(Number(renovaciones[0].n)).toBe(1);
    expect((await finDe(e.empresaId)) > antes).toBe(true);
  });

  it('un evento de una sesión desconocida se ignora sin efectos', async () => {
    const { e } = await pagoPendiente();
    const antes = await finDe(e.empresaId);
    const { cuerpo, firma } = eventoExitoso('sim_desconocida.x');
    const respuesta = await webhook(cuerpo, firma);
    expect([respuesta.status, respuesta.body.resultado]).toEqual([200, 'ignorado']);
    expect(await finDe(e.empresaId)).toBe(antes);
  });

  it('no acepta un proveedor distinto del configurado', async () => {
    const { cuerpo, firma } = eventoExitoso('x');
    const respuesta = await request(app.getHttpServer())
      .post('/api/v1/pagos/webhooks/otro')
      .set('Content-Type', 'application/json')
      .set('x-nexus-firma', firma)
      .send(cuerpo.toString('utf8'));
    expect(respuesta.status).toBe(400);
  });

  it('el evento llega sin sesión ni cabecera CSRF pero el cuerpo no puede traer una empresa', async () => {
    const cuerpo = Buffer.from(JSON.stringify({ empresa_id: randomUUID(), id: 'x' }));
    const respuesta = await webhook(cuerpo, pasarela.cabecera(cuerpo, reloj.ahora()));
    expect(respuesta.status).toBeGreaterThanOrEqual(400);
  });

  it('un pago al que la suscripción ya no admite se registra y avisa, sin renovar de más', async () => {
    const { e, admin, sesion } = await pagoPendiente();
    // Se paga por otra vía antes de que llegue este evento.
    const otro = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    await pagarEnElProveedor(otro.body.urlPago, '4242 4242 4242 4242');
    const renovada = await finDe(e.empresaId);

    const { cuerpo, firma } = eventoExitoso(sesion);
    expect((await webhook(cuerpo, firma)).body.resultado).toBe('procesado');
    expect(await finDe(e.empresaId)).toBe(renovada);
    const avisos = await datos.enEmpresa<{ titulo: string }>(
      e.empresaId,
      `SELECT titulo FROM notificacion WHERE tipo = 'pago' AND titulo LIKE '%ya estaba al día%'`,
    );
    expect(avisos.length).toBeGreaterThan(0);
  });
});

describe('HU-071 CA3: cobro fallido, reintentos y suspensión con gracia', () => {
  it('un pago rechazado avisa a quien administra y deja reintentar', async () => {
    const { e, admin } = await conSuscripcion(12);
    const antes = await finDe(e.empresaId);
    const inicio = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    const pago = await pagarEnElProveedor(inicio.body.urlPago, '4000 0000 0000 0002');
    expect(pago.headers.location).toContain('pago=fallido');
    expect(await finDe(e.empresaId)).toBe(antes);

    const estado = (await admin.get('/empresa/plan/pagos')).body;
    expect(estado.pagos[0]).toMatchObject({ estado: 'fallido', ultimoError: 'tarjeta_rechazada' });
    expect(estado.puedePagar).toBe(true);
    const avisos = (await admin.get('/notificaciones')).body.elementos as {
      tipo: string;
      titulo: string;
    }[];
    expect(avisos.some((a) => a.tipo === 'pago' && a.titulo.includes('no se completó'))).toBe(true);

    const otro = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    await pagarEnElProveedor(otro.body.urlPago, '4242 4242 4242 4242');
    expect((await finDe(e.empresaId)) > antes).toBe(true);
  });

  /** Activa el cobro automático con un método guardado, opcionalmente uno que será rechazado. */
  async function conRenovacionAutomatica(rechazada: boolean) {
    // La suscripción vence en 20 días: aún no toca cobrar (se cobra 3 días antes).
    const contexto = await conSuscripcion(20);
    const inicio = await contexto.admin.post('/empresa/plan/pagos', { guardarMetodo: true });
    await pagarEnElProveedor(inicio.body.urlPago, '4242 4242 4242 4242');
    // El pago anterior renovó 12 meses: se acerca el siguiente fin para probar el cobro.
    await datos.enEmpresa(
      contexto.e.empresaId,
      `UPDATE suscripcion SET fin = $1::date, inicio = $2::date`,
      [dia(2), dia(-363)],
    );
    expect(
      (await contexto.admin.put('/empresa/plan/pagos/renovacion-automatica', { activar: true }))
        .status,
    ).toBe(204);
    if (rechazada) {
      await datos.enEmpresa(
        contexto.e.empresaId,
        `UPDATE metodo_pago SET referencia = 'sim_no_prueba'`,
      );
    }
    return contexto;
  }

  const abierto = async (empresaId: string) =>
    (
      await datos.enEmpresa<{
        estado: string;
        intentos: number;
        origen: string;
        suspendio: boolean;
      }>(
        empresaId,
        `SELECT estado, intentos, origen, suspendio FROM pago WHERE origen = 'automatico'`,
      )
    )[0];

  const estadoEmpresa = async (empresaId: string): Promise<string> =>
    (await datos.enEmpresa<{ estado: string }>(empresaId, `SELECT estado FROM empresa`))[0].estado;

  it('exige un método guardado para activar la renovación automática', async () => {
    const { admin } = await conSuscripcion(20);
    const respuesta = await admin.put('/empresa/plan/pagos/renovacion-automatica', {
      activar: true,
    });
    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'SIN_METODO_DE_PAGO']);
  });

  it('cobra la renovación una sola vez por ciclo cuando falta poco para el fin', async () => {
    const { e } = await conRenovacionAutomatica(false);
    const antes = await finDe(e.empresaId);
    await trabajos(app);
    const renovada = await finDe(e.empresaId);
    expect(renovada > antes).toBe(true);
    expect((await abierto(e.empresaId)).estado).toBe('pagado');
    await trabajos(app);
    await trabajos(app);
    expect(await finDe(e.empresaId)).toBe(renovada);
    const cobros = await datos.enEmpresa<{ n: string }>(
      e.empresaId,
      `SELECT count(*) AS n FROM pago WHERE origen = 'automatico'`,
    );
    expect(Number(cobros[0].n)).toBe(1);
  });

  it('reintenta tras un fallo y si el método se corrige a tiempo no suspende', async () => {
    const { e } = await conRenovacionAutomatica(true);
    const antes = await finDe(e.empresaId);
    await trabajos(app);
    expect(await abierto(e.empresaId)).toMatchObject({ estado: 'fallido', intentos: 1 });
    await trabajos(app);
    // Sin esperar, no hay otro intento.
    expect((await abierto(e.empresaId)).intentos).toBe(1);

    reloj.avanzar(3 * 86_400 + 60);
    await trabajos(app);
    expect((await abierto(e.empresaId)).intentos).toBe(2);

    // La persona corrige la tarjeta; el siguiente intento cobra.
    await datos.enEmpresa(e.empresaId, `UPDATE metodo_pago SET referencia = 'sim_ok_nueva'`);
    reloj.avanzar(4 * 86_400);
    await trabajos(app);
    expect(await abierto(e.empresaId)).toMatchObject({ estado: 'pagado' });
    expect((await finDe(e.empresaId)) > antes).toBe(true);
    expect(await estadoEmpresa(e.empresaId)).toBe('Activa');
  });

  it('suspende solo al cumplirse los 15 días del primer fallo y se levanta al pagar', async () => {
    const { e, admin } = await conRenovacionAutomatica(true);
    // Un pago manual queda abierto en el proveedor: su confirmación llegará después.
    const abiertoEnProveedor = await admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    const sesion = sesionDe(abiertoEnProveedor.body.urlPago);

    await trabajos(app);
    expect((await abierto(e.empresaId)).intentos).toBe(1);

    for (const dias of [3, 4, 4]) {
      reloj.avanzar(dias * 86_400 + 60);
      await trabajos(app);
      expect(await estadoEmpresa(e.empresaId)).toBe('Activa');
    }
    expect((await abierto(e.empresaId)).intentos).toBe(4);

    // Día ~11: ya no quedan reintentos, pero la gracia sigue.
    reloj.avanzar(3 * 86_400);
    await trabajos(app);
    expect(await estadoEmpresa(e.empresaId)).toBe('Activa');

    // Día 15 desde el primer fallo.
    reloj.avanzar(2 * 86_400);
    await trabajos(app);
    expect(await estadoEmpresa(e.empresaId)).toBe('Suspendida');
    expect((await abierto(e.empresaId)).suspendio).toBe(true);

    // Llega la confirmación del pago abierto: se renueva y la empresa vuelve a estar activa.
    const { cuerpo, firma } = eventoExitoso(sesion);
    expect((await webhook(cuerpo, firma)).body.resultado).toBe('procesado');
    expect(await estadoEmpresa(e.empresaId)).toBe('Activa');
    expect((await abierto(e.empresaId)).suspendio).toBe(false);
    const eventos = await datos.enEmpresa<{ accion: string }>(
      e.empresaId,
      `SELECT accion FROM auditoria_evento WHERE accion IN ('pago.suspension', 'pago.reactivacion')`,
    );
    expect(eventos.map((x) => x.accion).sort()).toEqual(['pago.reactivacion', 'pago.suspension']);
  });

  it('no suspende por vencer: solo por un cobro automático fallido que agotó la gracia', async () => {
    const { e } = await conSuscripcion(-5);
    await trabajos(app);
    reloj.avanzar(40 * 86_400);
    await trabajos(app);
    expect(await estadoEmpresa(e.empresaId)).toBe('Activa');
  });

  it('quitar el método apaga la renovación automática', async () => {
    const { e, admin } = await conRenovacionAutomatica(false);
    expect((await admin.put('/empresa/plan/pagos/metodo/quitar')).status).toBe(204);
    const estado = (await admin.get('/empresa/plan/pagos')).body;
    expect([estado.metodo, estado.renovacionAutomatica]).toEqual([null, false]);
    const antes = await finDe(e.empresaId);
    await trabajos(app);
    expect(await finDe(e.empresaId)).toBe(antes);
  });
});

describe('HU-071: aislamiento entre empresas', () => {
  it('un pago de una empresa no se ve ni se confirma desde otra', async () => {
    const a = await conSuscripcion(10);
    const b = await conSuscripcion(10);
    const inicio = await a.admin.post('/empresa/plan/pagos', { guardarMetodo: false });
    const vistoPorB = (await b.admin.get('/empresa/plan/pagos')).body.pagos as unknown[];
    expect(vistoPorB).toHaveLength(0);
    await pagarEnElProveedor(inicio.body.urlPago, '4242 4242 4242 4242');
    expect((await b.admin.get('/empresa/plan/pagos')).body.pagos).toHaveLength(0);
    expect((await a.admin.get('/empresa/plan/pagos')).body.pagos).toHaveLength(1);
  });
});
