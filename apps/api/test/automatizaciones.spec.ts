// R3, bloque 5: avisos de tareas (HU-037), recordatorios y envíos (HU-065), reglas (HU-038) y
// ejecuciones (HU-039).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NotificacionesService } from '../src/modules/notificaciones';
import { diaEn, sumarDias } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import {
  aprueba,
  borrador,
  conectar,
  crearTipo,
  decidir,
  enviar,
  escenario,
  type Escenario,
  trabajos,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;

interface Aviso {
  tipo: string;
  titulo: string;
  enlace: string | null;
}

interface Tarea {
  id: string;
  titulo: string;
  version: number;
  responsable: { id: string } | null;
  entidad: { tipo: string; id: string } | null;
}

interface Ejecucion {
  id: string;
  regla: string;
  estado: string;
  intentos: number;
  nivel: number;
  error: string | null;
}

async function reconectar(): Promise<void> {
  [admin, ana, luis, rosa] = await Promise.all(
    [e.admin, e.ana, e.luis, e.rosa].map((u) => conectar(app, u)),
  );
}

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
  await reconectar();
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const hoy = () => diaEn('America/Lima', reloj.ahora());

async function pasar(segundos: number): Promise<void> {
  reloj.avanzar(segundos);
  await trabajos(app);
  await reconectar();
}

const avisos = async (cliente: Cliente): Promise<Aviso[]> =>
  (await cliente.get('/notificaciones')).body.elementos as Aviso[];

const cuantos = async (cliente: Cliente, tipo: string): Promise<number> =>
  (await avisos(cliente)).filter((a) => a.tipo === tipo).length;

async function crearTarea(cliente: Cliente, extra: object = {}): Promise<string> {
  const respuesta = await cliente.post('/tareas', {
    titulo: 'Ordenar el archivo',
    prioridad: 'Media',
    fechaLimite: sumarDias(hoy(), 5),
    responsableId: e.ana.id,
    ...extra,
  });
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body.id as string;
}

const tareas = async (): Promise<Tarea[]> => (await admin.get('/tareas')).body.elementos as Tarea[];

async function mover(cliente: Cliente, id: string, accion: string): Promise<void> {
  const { version } = (await cliente.get(`/tareas/${id}`)).body as Tarea;
  expect((await cliente.post(`/tareas/${id}/${accion}`, { version })).status).toBe(204);
}

const regla = (extra: object = {}) => ({
  nombre: 'Seguimiento',
  entidad: 'tarea',
  evento: 'creacion',
  condiciones: [],
  accion: { tipo: 'notificar', usuarioId: e.rosa.id, mensaje: 'Hay una tarea nueva' },
  activa: true,
  ...extra,
});

async function crearRegla(extra: object = {}): Promise<string> {
  const respuesta = await admin.post('/automatizaciones/reglas', regla(extra));
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body.id as string;
}

const ejecuciones = async (): Promise<Ejecucion[]> =>
  (await admin.get('/automatizaciones/ejecuciones')).body.elementos as Ejecucion[];

const estados = async (): Promise<string[]> => (await ejecuciones()).map((x) => x.estado).sort();

describe('HU-037 avisos de tareas', () => {
  it('CA1: avisa al asignar, el día en que vence y cuando venció, una sola vez', async () => {
    await crearTarea(admin, { fechaLimite: sumarDias(hoy(), 1) });
    expect(await cuantos(ana, 'tarea_asignada')).toBe(1);

    await trabajos(app);
    expect(await cuantos(ana, 'tarea_por_vencer')).toBe(0);
    await pasar(86_400);
    await trabajos(app);
    expect(await cuantos(ana, 'tarea_por_vencer')).toBe(1);
    expect(await cuantos(ana, 'tarea_vencida')).toBe(0);
    await pasar(86_400);
    await trabajos(app);
    expect(await cuantos(ana, 'tarea_vencida')).toBe(1);
  });

  it('CA2: no avisa de lo completado ni de lo cancelado', async () => {
    const hecha = await crearTarea(admin, { fechaLimite: sumarDias(hoy(), 1) });
    const anulada = await crearTarea(admin, { fechaLimite: sumarDias(hoy(), 1) });
    await mover(ana, hecha, 'iniciar');
    await mover(ana, hecha, 'completar');
    await mover(admin, anulada, 'cancelar');

    await pasar(86_400);
    await pasar(86_400);
    expect(await cuantos(ana, 'tarea_por_vencer')).toBe(0);
    expect(await cuantos(ana, 'tarea_vencida')).toBe(0);
  });
});

describe('HU-065 recordatorios y envíos', () => {
  it('CA1: insiste con la frecuencia y hasta el máximo configurados', async () => {
    const guardada = await admin.put('/notificaciones/recordatorios', {
      reglas: [{ evento: 'tarea_vencida', cadaHoras: 24, maximo: 2 }],
    });
    expect(guardada.status).toBe(204);
    const configuracion = (await admin.get('/notificaciones/recordatorios')).body;
    expect(configuracion).toContainEqual({ evento: 'tarea_vencida', cadaHoras: 24, maximo: 2 });
    expect(configuracion).toContainEqual({ evento: 'vencida', cadaHoras: null, maximo: null });

    await crearTarea(admin, { fechaLimite: hoy() });
    // El aviso de vencida y, después, dos recordatorios: ni uno más.
    for (const esperados of [1, 2, 3, 3]) {
      await pasar(86_400);
      expect(await cuantos(ana, 'tarea_vencida')).toBe(esperados);
    }
    expect((await avisos(ana)).map((a) => a.titulo)).toContain(
      'Recordatorio: La tarea "Ordenar el archivo" venció',
    );
  });

  it('CA2: el registro muestra estado, intentos y causa, sin el contenido', async () => {
    await crearTarea(admin);
    await trabajos(app);

    const { elementos } = (await admin.get('/notificaciones/envios')).body;
    expect(elementos.length).toBeGreaterThan(0);
    for (const envio of elementos) {
      expect(['Pendiente', 'Enviado', 'Fallido', 'Omitido']).toContain(envio.estado);
      expect(typeof envio.intentos).toBe('number');
      expect(envio).toHaveProperty('causa');
      expect(envio).not.toHaveProperty('cuerpo');
      expect(envio.asunto).not.toContain('Ordenar el archivo');
    }
    expect((await ana.get('/notificaciones/envios')).status).toBe(403);
    expect((await ana.put('/notificaciones/recordatorios', { reglas: [] })).status).toBe(403);
  });
});

describe('HU-038 reglas de automatización', () => {
  it('CA1 y CA2: al cambiar de estado y cumplirse la condición, crea una tarea', async () => {
    const tipoId = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    await crearRegla({
      entidad: 'solicitud',
      evento: 'cambio_estado',
      condiciones: [
        { campo: 'estado', operador: 'igual', valor: 'Aprobada' },
        { campo: 'importe', operador: 'mayor_igual', valor: '1000' },
      ],
      accion: {
        tipo: 'crear_tarea',
        titulo: 'Coordinar la entrega',
        prioridad: 'Alta',
        diasPlazo: 3,
        responsableId: e.rosa.id,
      },
    });

    const aprobar = async (monto: string) => {
      const id = await borrador(ana, tipoId, { monto: { monto } });
      await enviar(ana, id);
      expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
      return id;
    };
    await aprobar('250.00');
    const grande = await aprobar('1500.00');
    await trabajos(app);
    await trabajos(app);

    const creadas = await tareas();
    expect(creadas).toHaveLength(1);
    expect(creadas[0]).toMatchObject({
      titulo: 'Coordinar la entrega',
      responsable: { id: e.rosa.id },
      entidad: { tipo: 'solicitud', id: grande },
    });
    expect(await estados()).toEqual(['Exitosa']);
  });

  it('CA2: asigna una tarea, avisa a una persona e inicia un flujo', async () => {
    const tipoId = await crearTipo(admin, {
      campos: [{ id: 'detalle', etiqueta: 'Detalle', tipo: 'texto_largo', obligatorio: false }],
      etapas: [aprueba(e.luis)],
    });
    await crearRegla({
      nombre: 'Reasignar',
      accion: { tipo: 'asignar_tarea', responsableId: e.rosa.id },
    });
    await crearRegla({ nombre: 'Avisar' });
    await crearRegla({
      nombre: 'Revisión',
      evento: 'cambio_estado',
      condiciones: [{ campo: 'estado', operador: 'igual', valor: 'Completada' }],
      accion: { tipo: 'iniciar_flujo', tipoId, asunto: 'Revisar lo completado' },
    });

    const id = await crearTarea(admin);
    await trabajos(app);
    expect((await tareas())[0].responsable).toMatchObject({ id: e.rosa.id });
    expect(await avisos(rosa)).toContainEqual(
      expect.objectContaining({
        tipo: 'automatizacion',
        titulo: 'Hay una tarea nueva',
        enlace: `/tareas/${id}`,
      }),
    );

    await mover(rosa, id, 'iniciar');
    await mover(rosa, id, 'completar');
    await trabajos(app);
    const bandeja = (await luis.get('/solicitudes?bandeja=por_aprobar')).body.elementos;
    expect(JSON.stringify(bandeja)).toContain('Revisar lo completado');
    expect(await estados()).toEqual(['Exitosa', 'Exitosa', 'Exitosa']);
  });

  it('CA2: ninguna acción decide, y solo la configura quien administra', async () => {
    const aprobadora = await admin.post(
      '/automatizaciones/reglas',
      regla({ accion: { tipo: 'aprobar' } }),
    );
    expect([aprobadora.status, aprobadora.body.campo]).toEqual([422, 'tipo']);
    expect((await ana.post('/automatizaciones/reglas', regla())).status).toBe(403);
    expect((await ana.get('/automatizaciones/ejecuciones')).status).toBe(403);
  });

  it('CA3: desactivada no actúa y conserva su configuración', async () => {
    const id = await crearRegla();
    const [antes] = (await admin.get('/automatizaciones/reglas')).body;
    const apagada = await admin.put(`/automatizaciones/reglas/${id}`, {
      ...regla({ activa: false }),
      version: 1,
    });
    expect(apagada.status).toBe(204);

    await crearTarea(admin);
    await trabajos(app);
    expect(await ejecuciones()).toHaveLength(0);
    const [despues] = (await admin.get('/automatizaciones/reglas')).body;
    expect(despues).toEqual({ ...antes, activa: false, version: 2 });

    const repetida = await admin.post('/automatizaciones/reglas', regla({ nombre: 'seguimiento' }));
    expect(repetida.status).toBe(409);
  });

  it('CA4: respeta el módulo y la empresa', async () => {
    const tipoId = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const id = await crearRegla({
      entidad: 'solicitud',
      accion: {
        tipo: 'crear_tarea',
        titulo: 'Revisar',
        prioridad: 'Baja',
        diasPlazo: 1,
        responsableId: e.rosa.id,
      },
    });
    await datos.enEmpresa(
      e.empresaId,
      `UPDATE empresa SET modulos = array_remove(modulos, 'tareas') WHERE id = $1`,
      [e.empresaId],
    );
    await borrador(ana, tipoId);
    await trabajos(app);
    const [fallida] = await ejecuciones();
    expect(fallida).toMatchObject({
      estado: 'Fallida',
      intentos: 1,
      error: 'El módulo de la acción no está habilitado.',
    });

    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/automatizaciones/reglas')).body).toEqual([]);
    expect((await ajeno.post(`/automatizaciones/ejecuciones/${fallida.id}/reintento`)).status).toBe(
      404,
    );
    const robada = await ajeno.put(`/automatizaciones/reglas/${id}`, { ...regla(), version: 1 });
    expect(robada.status).toBe(404);
  });

  it('CA4: la cadena se corta al tercer nivel', async () => {
    await crearRegla({
      accion: {
        tipo: 'crear_tarea',
        titulo: 'Eco',
        prioridad: 'Baja',
        diasPlazo: 1,
        responsableId: e.ana.id,
      },
    });
    await crearTarea(admin);
    for (let vuelta = 0; vuelta < 5; vuelta++) await trabajos(app);

    expect(await tareas()).toHaveLength(4);
    expect(await estados()).toEqual(['Exitosa', 'Exitosa', 'Exitosa', 'Omitida']);
  });
});

describe('HU-039 ejecuciones y reintentos', () => {
  /** El envío del aviso de la automatización falla las primeras `veces`. */
  function fallar(veces: number): void {
    const servicio = app.get(NotificacionesService, { strict: false });
    const original = servicio.notificar.bind(servicio);
    let restantes = veces;
    jest.spyOn(servicio, 'notificar').mockImplementation((trx, aviso) => {
      if (aviso.tipo === 'automatizacion' && restantes-- > 0) {
        return Promise.reject(new Error('tiempo agotado'));
      }
      return original(trx, aviso);
    });
  }

  it('CA1 y CA2: una ejecución por regla y evento, con su detalle', async () => {
    await crearRegla();
    await crearTarea(admin);
    await trabajos(app);
    await trabajos(app);

    const lista = await ejecuciones();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ regla: 'Seguimiento', estado: 'Exitosa', error: null });
    expect(lista[0]).toHaveProperty('eventoId');
    expect(lista[0]).toHaveProperty('creada');
    expect(await cuantos(rosa, 'automatizacion')).toBe(1);
  });

  it('CA3: reintenta con esperas crecientes ante un fallo transitorio', async () => {
    await crearRegla();
    await crearTarea(admin);
    fallar(1);
    await trabajos(app);
    expect((await ejecuciones())[0]).toMatchObject({ estado: 'Pendiente', intentos: 1 });

    // Antes de la espera no se vuelve a intentar.
    await trabajos(app);
    expect((await ejecuciones())[0].intentos).toBe(1);
    await pasar(61);
    expect((await ejecuciones())[0]).toMatchObject({ estado: 'Exitosa', intentos: 2 });
  });

  it('CA3: tras tres reintentos queda Fallida y admite reintento manual', async () => {
    await crearRegla();
    await crearTarea(admin);
    fallar(4);
    await trabajos(app);
    for (const espera of [61, 301, 1801]) await pasar(espera);

    const [fallida] = await ejecuciones();
    expect(fallida).toMatchObject({ estado: 'Fallida', intentos: 4 });
    const reintento = `/automatizaciones/ejecuciones/${fallida.id}/reintento`;
    expect((await admin.post(reintento)).status).toBe(204);
    expect((await admin.post(reintento)).status).toBe(409);
    await trabajos(app);
    expect((await ejecuciones())[0]).toMatchObject({ estado: 'Exitosa', intentos: 1 });
    expect(await cuantos(rosa, 'automatizacion')).toBe(1);
  });

  it('una empresa suspendida conserva lo pendiente hasta reactivarse (HU-004 CA3)', async () => {
    await crearRegla();
    await crearTarea(admin);
    const cambiar = (estado: string) =>
      datos.enEmpresa(e.empresaId, 'UPDATE empresa SET estado = $2 WHERE id = $1', [
        e.empresaId,
        estado,
      ]);
    await cambiar('Suspendida');
    await trabajos(app);
    await cambiar('Activa');
    expect(await estados()).toEqual(['Pendiente']);
    await trabajos(app);
    expect(await estados()).toEqual(['Exitosa']);
  });
});
