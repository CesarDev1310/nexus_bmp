// HU-070 (consumo), HU-050 (planes y límites) y HU-051 (Mi plan).
import './entorno-pruebas';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { MODULOS } from '../src/modules/empresas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import { ingresarConMfa } from './soporte/identidad';
import {
  adjuntar,
  aprueba,
  borrador,
  conectar,
  crearTipo,
  escenario,
  type Escenario,
  PDF,
  trabajos,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let superadmin: { id: string; correo: string; secreto: Buffer };

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  superadmin = await datos.superadmin();
});

beforeEach(() => reloj.avanzar(61));

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function comoSuper(): Promise<Cliente> {
  const cliente = new Cliente(app);
  await ingresarConMfa(cliente, superadmin.correo, superadmin.secreto, reloj);
  return cliente;
}

const dia = (desfase = 0): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(
    new Date(reloj.ahora().getTime() + desfase * 86_400_000),
  );

const TODOS = [...MODULOS];

const plan = (extra: Record<string, unknown> = {}) => ({
  nombre: `Plan ${randomUUID().slice(0, 8)}`,
  maxUsuarios: null,
  maxAlmacenamientoMb: null,
  modulos: TODOS,
  activo: true,
  ...extra,
});

interface Suscripcion {
  id: string;
  version: number;
  plan: string;
  planId: string;
}

async function crearPlan(superior: Cliente, extra: Record<string, unknown> = {}): Promise<string> {
  const creado = await superior.post('/plataforma/planes', plan(extra));
  expect(creado.status).toBe(201);
  return creado.body.id as string;
}

async function suscribir(superior: Cliente, empresaId: string, planId: string): Promise<void> {
  const creada = await superior.post(`/plataforma/empresas/${empresaId}/suscripciones`, {
    planId,
    inicio: dia(),
    fin: dia(365),
  });
  expect(creada.status).toBe(201);
}

const vigente = async (superior: Cliente, empresaId: string): Promise<Suscripcion> =>
  (await superior.get(`/plataforma/empresas/${empresaId}/suscripciones`)).body[0] as Suscripcion;

const invitacion = () => ({
  nombres: 'Rosa',
  apellidos: 'Quispe',
  correo: `r.${randomUUID().slice(0, 18)}@andina.test`,
});

const avisosDe = async (cliente: Cliente) =>
  (
    (await cliente.get('/notificaciones')).body.elementos as {
      tipo: string;
      titulo: string;
      enlace: string;
    }[]
  ).filter((n) => n.tipo === 'consumo_plan');

describe('HU-050 Planes y límites', () => {
  let superior: Cliente;
  let e: Escenario;
  let admin: Cliente;
  /** El escenario crea ocho usuarios activos. */
  const OCHO = 8;

  beforeEach(async () => {
    superior = await comoSuper();
    e = await escenario(datos);
    admin = await conectar(app, e.admin);
  });

  it('CA1: define nombre, límites y módulos; el nombre no se repite', async () => {
    const nuevo = plan({ maxUsuarios: 25, maxAlmacenamientoMb: 1024 });
    const creado = await superior.post('/plataforma/planes', nuevo);
    expect(creado.status).toBe(201);

    const repetido = await superior.post('/plataforma/planes', {
      ...nuevo,
      nombre: nuevo.nombre.toUpperCase(),
    });
    expect([repetido.status, repetido.body.codigo]).toEqual([409, 'PLAN_DUPLICADO']);

    for (const [campo, valor] of [
      ['maxUsuarios', 0],
      ['maxAlmacenamientoMb', 1.5],
      ['modulos', ['solicitudes']],
      ['modulos', ['configuracion', 'otro']],
      ['nombre', ''],
    ] as const) {
      const rechazo = await superior.post('/plataforma/planes', plan({ [campo]: valor }));
      expect([rechazo.status, rechazo.body.campo]).toEqual([422, campo]);
    }

    const edicion = { ...nuevo, maxUsuarios: 30, version: 1 };
    expect((await superior.put(`/plataforma/planes/${creado.body.id}`, edicion)).status).toBe(204);
    expect((await superior.put(`/plataforma/planes/${creado.body.id}`, edicion)).body.codigo).toBe(
      'CONFLICTO_VERSION',
    );
    const guardado = ((await superior.get('/plataforma/planes')).body as { id: string }[]).find(
      (p) => p.id === creado.body.id,
    );
    expect(guardado).toMatchObject({ maxUsuarios: 30, version: 2 });
    expect((await admin.post('/plataforma/planes', plan())).status).toBe(403);
  });

  it('CA2: el cambio de plan queda en el historial de la suscripción', async () => {
    const basico = await crearPlan(superior, { nombre: `Básico ${randomUUID().slice(0, 8)}` });
    const pro = await crearPlan(superior, { nombre: `Pro ${randomUUID().slice(0, 8)}` });
    const retirado = await crearPlan(superior, { activo: false });
    await suscribir(superior, e.empresaId, basico);
    const actual = await vigente(superior, e.empresaId);
    const cambiar = (planId: string, version = actual.version) =>
      superior.post(`/plataforma/empresas/${e.empresaId}/suscripciones/${actual.id}/plan`, {
        version,
        planId,
      });

    expect((await cambiar(basico)).body.campo).toBe('planId');
    expect((await cambiar(retirado)).body.campo).toBe('planId');
    expect((await cambiar(randomUUID())).body.campo).toBe('planId');
    reloj.avanzar(60);
    const cambio = await cambiar(pro);
    expect([cambio.status, cambio.body.avisos]).toEqual([200, []]);
    expect((await cambiar(basico)).body.codigo).toBe('CONFLICTO_VERSION');

    const historial = (
      await superior.get(`/plataforma/empresas/${e.empresaId}/suscripciones/historial`)
    ).body as { accion: string; plan: string; usuarioId: string }[];
    expect(historial.map((m) => m.accion)).toEqual(['cambio', 'alta']);
    expect(historial[0].plan).toMatch(/^Pro /);
    expect(historial[1].plan).toMatch(/^Básico /);
    expect(historial[0].usuarioId).toBe(superadmin.id);
    const eventos = await datos.eventos(e.empresaId);
    expect(eventos.filter((x) => x.accion === 'suscripcion.plan')).toHaveLength(1);
  });

  it('CA3: al llegar al límite no se crean ni se reactivan usuarios, ni a la vez', async () => {
    await suscribir(superior, e.empresaId, await crearPlan(superior, { maxUsuarios: OCHO + 1 }));

    const simultaneas = await Promise.all([
      admin.post('/usuarios', invitacion()),
      admin.post('/usuarios', invitacion()),
      admin.post('/usuarios', invitacion()),
    ]);
    expect(simultaneas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(simultaneas.find((r) => r.status === 409)!.body.codigo).toBe('LIMITE_DEL_PLAN');

    // Desactivar libera el cupo; reactivar lo vuelve a necesitar.
    expect((await admin.post(`/usuarios/${e.rosa.id}/desactivar`, {})).status).toBe(204);
    expect((await admin.post('/usuarios', invitacion())).status).toBe(201);
    const reactivar = await admin.post(`/usuarios/${e.rosa.id}/reactivar`);
    expect([reactivar.status, reactivar.body.codigo]).toEqual([409, 'LIMITE_DEL_PLAN']);
  });

  it('CA3: el almacenamiento del plan cierra la puerta a archivos nuevos', async () => {
    await suscribir(superior, e.empresaId, await crearPlan(superior, { maxAlmacenamientoMb: 1 }));
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const ana = await conectar(app, e.ana);
    const solicitudId = await borrador(ana, tipo);

    const casiLleno = Buffer.concat([PDF, Buffer.alloc(1024 * 1024 - PDF.length - 10)]);
    const subir = (contenido: Buffer, nombre: string) =>
      admin.adjuntar('post', '/documentos', contenido, `${nombre}.pdf`, {
        nombre,
        categoria: 'Políticas',
        entidadTipo: 'empresa',
      });
    expect((await subir(casiLleno, 'grande')).status).toBe(201);

    const segundo = await subir(PDF, 'otro');
    expect([segundo.status, segundo.body.codigo]).toEqual([409, 'LIMITE_DEL_PLAN']);
    const adjunto = await ana.adjuntar(
      'post',
      `/solicitudes/${solicitudId}/adjuntos`,
      PDF,
      'sustento.pdf',
    );
    expect([adjunto.status, adjunto.body.codigo]).toEqual([409, 'LIMITE_DEL_PLAN']);
  });

  it('CA4: bajar de plan se permite, informa el exceso y bloquea las altas', async () => {
    const amplio = await crearPlan(superior);
    const menor = await crearPlan(superior, {
      maxUsuarios: 2,
      modulos: ['configuracion', 'solicitudes'],
    });
    await suscribir(superior, e.empresaId, amplio);
    await datos.enEmpresa(
      e.empresaId,
      `UPDATE empresa SET modulos = '{configuracion,solicitudes,documentos}'`,
    );
    const actual = await vigente(superior, e.empresaId);

    const cambio = await superior.post(
      `/plataforma/empresas/${e.empresaId}/suscripciones/${actual.id}/plan`,
      { version: actual.version, planId: menor },
    );
    expect(cambio.status).toBe(200);
    expect(cambio.body.avisos).toEqual([
      `Hay ${OCHO} usuarios y el plan admite 2.`,
      'Siguen habilitados módulos que el plan no incluye: documentos.',
    ]);

    // Nada se desactiva solo.
    expect((await admin.get('/usuarios')).body.total).toBe(OCHO);
    expect((await admin.get('/documentos')).status).toBe(200);
    expect((await admin.post('/usuarios', invitacion())).body.codigo).toBe('LIMITE_DEL_PLAN');

    // Los módulos que ya estaban se conservan; uno nuevo fuera del plan no se habilita.
    const modulos = (lista: string[]) =>
      superior.put(`/plataforma/empresas/${e.empresaId}/modulos`, { modulos: lista });
    expect((await modulos(['configuracion', 'solicitudes', 'documentos'])).status).toBe(204);
    const fuera = await modulos(['configuracion', 'solicitudes', 'documentos', 'gastos']);
    expect([fuera.status, fuera.body.codigo, fuera.body.campo]).toEqual([
      409,
      'LIMITE_DEL_PLAN',
      'modulos',
    ]);
  });

  it('una empresa sin plan del catálogo no tiene límites', async () => {
    expect((await admin.post('/usuarios', invitacion())).status).toBe(201);
    expect((await admin.get('/empresa/plan')).body).toMatchObject({
      suscripcion: null,
      limites: null,
      avisos: [],
    });
  });
});

describe('HU-070 y HU-051 Consumo y Mi plan', () => {
  let superior: Cliente;
  let e: Escenario;
  let admin: Cliente;

  beforeEach(async () => {
    superior = await comoSuper();
    e = await escenario(datos);
    admin = await conectar(app, e.admin);
  });

  const consumo = async () => {
    // La empresa recién creada puede no estar en la primera página.
    for (let pagina = 1; ; pagina += 1) {
      const { body } = await superior.get(`/plataforma/consumo?pagina=${pagina}&tamano=100`);
      const fila = (
        body.elementos as { empresaId: string; corte: string; modulos: string[] }[]
      ).find((f) => f.empresaId === e.empresaId);
      if (fila) return fila;
      if (pagina * 100 >= body.total) throw new Error('La empresa no figura en el consumo');
    }
  };

  it('HU-070: cuenta usuarios, almacenamiento y módulos, sin foto de más de una hora', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const ana = await conectar(app, e.ana);
    await adjuntar(ana, await borrador(ana, tipo));
    expect((await admin.post('/usuarios', invitacion())).status).toBe(201);

    const primera = await consumo();
    expect(primera).toMatchObject({
      usuariosActivos: 8,
      usuariosInvitados: 1,
      almacenamientoBytes: PDF.length,
      plan: null,
      maxUsuarios: null,
    });
    expect(primera.modulos).toContain('solicitudes');
    // Solo cifras agregadas: ni nombres de personas ni de archivos.
    expect(JSON.stringify(primera)).not.toContain('@');

    reloj.avanzar(10 * 60);
    superior = await comoSuper();
    expect((await consumo()).corte).toBe(primera.corte);

    reloj.avanzar(50 * 60);
    superior = await comoSuper();
    const renovada = await consumo();
    const edad = reloj.ahora().getTime() - new Date(renovada.corte).getTime();
    expect(edad).toBeLessThan(60 * 60 * 1000);
    expect(renovada.corte).not.toBe(primera.corte);
    expect((await admin.get('/plataforma/consumo')).status).toBe(401);
  });

  it('HU-051: la empresa ve su plan y se le avisa al 80 % y al 100 %, una sola vez', async () => {
    await suscribir(superior, e.empresaId, await crearPlan(superior, { maxUsuarios: 10 }));

    expect((await admin.get('/empresa/plan')).body).toMatchObject({
      suscripcion: { estado: 'Activa', fin: dia(365) },
      limites: { maxUsuarios: 10, maxAlmacenamientoMb: null },
      usuariosActivos: 8,
      avisos: [{ recurso: 'usuarios', nivel: 80 }],
    });
    await trabajos(app);
    reloj.avanzar(60 * 60);
    await trabajos(app);
    admin = await conectar(app, e.admin);
    let avisos = await avisosDe(admin);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      titulo: 'El consumo de usuarios llegó al 80 % del plan',
      enlace: '/mi-plan',
    });

    for (let i = 0; i < 2; i += 1) {
      expect((await admin.post('/usuarios', invitacion())).status).toBe(201);
    }
    reloj.avanzar(60 * 60);
    await trabajos(app);
    await trabajos(app);
    admin = await conectar(app, e.admin);
    avisos = await avisosDe(admin);
    expect(avisos.map((a) => a.titulo)).toEqual([
      'El consumo de usuarios llegó al 100 % del plan',
      'El consumo de usuarios llegó al 80 % del plan',
    ]);

    const ana = await conectar(app, e.ana);
    expect(await avisosDe(ana)).toEqual([]);
    expect((await ana.get('/empresa/plan')).status).toBe(403);
  }, 90_000);

  it('una empresa no ve el consumo de otra', async () => {
    const otra = await escenario(datos);
    await suscribir(superior, otra.empresaId, await crearPlan(superior, { maxUsuarios: 20 }));
    expect((await admin.get('/empresa/plan')).body.limites).toBeNull();
  });
});
