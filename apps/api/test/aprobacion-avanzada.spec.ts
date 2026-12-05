// R2, bloque 2: delegación, rutas condicionales, calendario laboral y preferencias.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { diaEn, inicioDelDia, sumarDias } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
import {
  aprueba,
  borrador,
  conectar,
  crearTipo,
  decidir,
  detalle,
  enviada,
  escenario,
  type Escenario,
  ids,
  trabajos,
} from './soporte/solicitudes';

const ZONA = 'America/Lima';
const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await conectarTodos();
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function conectarTodos(): Promise<void> {
  admin = await conectar(app, e.admin);
  ana = await conectar(app, e.ana);
  luis = await conectar(app, e.luis);
  rosa = await conectar(app, e.rosa);
}

/** Mueve el reloj hacia adelante y vuelve a iniciar las sesiones. */
async function hasta(instante: Date): Promise<void> {
  reloj.avanzar((instante.getTime() - reloj.ahora().getTime()) / 1000);
  await conectarTodos();
}

const hoy = () => diaEn(ZONA, reloj.ahora());

const delegar = (quien: Cliente, a: UsuarioPrueba, desde = hoy(), fin = sumarDias(desde, 2)) =>
  quien.post('/delegaciones', { delegadoId: a.id, desde, hasta: fin });

const porAprobar = async (quien: Cliente) =>
  ids((await quien.get('/solicitudes?bandeja=por_aprobar')).body);

const avisos = async (quien: Cliente, solicitudId: string) =>
  (
    (await quien.get('/notificaciones?tamano=100')).body as {
      elementos: { tipo: string; solicitudId: string }[];
    }
  ).elementos
    .filter((n) => n.solicitudId === solicitudId)
    .map((n) => n.tipo);

const correos = async (usuario: UsuarioPrueba, solicitudId: string) =>
  (
    await datos.sinEmpresa<{ asunto: string }>(
      `SELECT asunto FROM cola.correo WHERE destinatario = $1 AND cuerpo LIKE $2 ORDER BY id`,
      [usuario.correo, `%${solicitudId}%`],
    )
  ).map((f) => f.asunto);

const monto = (valor: string, extra: object = {}) => ({ monto: { monto: valor, ...extra } });

describe('HU-059 Delegación por ausencia', () => {
  it('CA1: exige un delegado elegible, un inicio no pasado y como máximo 90 días', async () => {
    expect((await delegar(luis, e.carlos)).status).toBe(422);
    expect((await delegar(luis, e.luis)).status).toBe(422);
    expect((await delegar(luis, e.rosa, sumarDias(hoy(), -1))).status).toBe(422);
    expect((await delegar(luis, e.rosa, hoy(), sumarDias(hoy(), 90))).status).toBe(422);
    expect((await delegar(luis, e.rosa, hoy(), sumarDias(hoy(), 89))).status).toBe(201);

    const { body } = await luis.get('/delegaciones');
    expect(body.delegaciones).toHaveLength(1);
    expect(body.delegaciones[0]).toMatchObject({ estado: 'Vigente', delegado: { id: e.rosa.id } });
    const candidatos = (body.candidatos as { id: string }[]).map((c) => c.id);
    expect(candidatos).toContain(e.ana.id);
    expect(candidatos).not.toContain(e.carlos.id);
    expect(candidatos).not.toContain(e.luis.id);
  });

  it('CA2: rechaza cadenas y ciclos', async () => {
    expect((await delegar(luis, e.rosa)).status).toBe(201);
    for (const [quien, a] of [
      [rosa, e.ana],
      [rosa, e.luis],
      [ana, e.luis],
      [luis, e.ana],
    ] as const) {
      const respuesta = await delegar(quien, a);
      expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'DELEGACION_EN_CONFLICTO']);
    }
  });

  it('el delegado ve y decide en nombre del titular', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    expect((await delegar(luis, e.rosa)).status).toBe(201);
    const id = await enviada(ana, tipo);

    expect(await porAprobar(rosa)).toContain(id);
    expect(await porAprobar(luis)).not.toContain(id);
    expect(await avisos(rosa, id)).toEqual(['delegada']);
    expect(await avisos(luis, id)).toEqual([]);
    const vista = await detalle(rosa, id);
    expect(vista.etapa?.aprobadores.map((a) => a.id)).toEqual([e.rosa.id]);
    expect(vista.acciones.decidir).toBe(true);

    // Quien delegó la sigue viendo, pero no decide.
    expect((await detalle(luis, id)).acciones.decidir).toBe(false);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(403);

    expect((await decidir(rosa, id, 'aprobar')).status).toBe(204);
    const final = (await ana.get(`/solicitudes/${id}`)).body as {
      eventos: { tipo: string; usuario: { id: string }; enNombreDe: { id: string } | null }[];
    };
    const decision = final.eventos.find((x) => x.tipo === 'aprobacion');
    expect(decision?.usuario.id).toBe(e.rosa.id);
    expect(decision?.enNombreDe?.id).toBe(e.luis.id);
    // D-24: conserva lo que vio al decidir.
    expect((await rosa.get(`/solicitudes/${id}`)).status).toBe(200);
  });

  it('CA3: el delegado no decide sus propias solicitudes; las conserva el titular', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    expect((await delegar(luis, e.ana)).status).toBe(201);
    const id = await enviada(ana, tipo);

    expect((await detalle(ana, id)).acciones.decidir).toBe(false);
    expect(await porAprobar(ana)).not.toContain(id);
    expect(await porAprobar(luis)).toContain(id);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  });

  it('alcanza lo ya abierto y al anularla vuelve al titular sin reiniciar el plazo', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 48)] });
    const id = await enviada(ana, tipo);
    const antes = (await detalle(ana, id)).etapa?.venceEn;

    const creada = await delegar(luis, e.rosa);
    expect(await porAprobar(rosa)).toContain(id);
    expect(await avisos(rosa, id)).toEqual(['delegada']);

    reloj.avanzar(60);
    expect((await luis.post(`/delegaciones/${creada.body.id as string}/anular`)).status).toBe(204);
    expect(await porAprobar(rosa)).not.toContain(id);
    expect(await porAprobar(luis)).toContain(id);
    expect((await detalle(ana, id)).etapa?.venceEn).toBe(antes);
    // Quien representó y ya no: la solicitud cambió, no desapareció.
    const tarde = await rosa.post(`/solicitudes/${id}/aprobar`, { version: 2 });
    expect(tarde.status).toBe(409);
  });

  it('CA4 a CA6: rige de las 00:00 del inicio a las 23:59:59 del fin', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const inicio = sumarDias(hoy(), 2);
    expect((await delegar(luis, e.rosa, inicio, inicio)).status).toBe(201);
    const primera = await enviada(ana, tipo);
    const segunda = await enviada(ana, tipo);
    expect(await porAprobar(rosa)).toEqual([]);

    await hasta(inicioDelDia(inicio, ZONA));
    await trabajos(app);
    expect(await porAprobar(rosa)).toEqual(expect.arrayContaining([primera, segunda]));
    expect(await avisos(rosa, primera)).toEqual(['delegada']);

    await hasta(new Date(inicioDelDia(sumarDias(inicio, 1), ZONA).getTime() - 1000));
    expect((await decidir(rosa, primera, 'aprobar')).status).toBe(204);

    const { version } = await detalle(rosa, segunda);
    reloj.avanzar(1);
    const fuera = await rosa.post(`/solicitudes/${segunda}/aprobar`, { version });
    expect(fuera.status).toBe(409);
    expect(await porAprobar(luis)).toContain(segunda);
  });

  it('nadie anula ni usa la delegación de otra empresa', async () => {
    const creada = await delegar(luis, e.rosa);
    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.luis);
    expect((await ajeno.post(`/delegaciones/${creada.body.id as string}/anular`)).status).toBe(404);
    expect((await ajeno.get('/delegaciones')).body.delegaciones).toEqual([]);
    expect((await delegar(ajeno, e.rosa)).status).toBe(422);
    expect((await rosa.post(`/delegaciones/${creada.body.id as string}/anular`)).status).toBe(404);
  });
});

interface Simulacion {
  ruta: string | null;
  importeBase: string | null;
  etapas: { aprobadores: { id: string }[] }[];
}

describe('HU-060 Rutas condicionales', () => {
  const rutaAlta = () => ({
    nombre: 'Importes altos',
    areaIds: [],
    importeDesde: '1000',
    importeHasta: null,
    etapas: [aprueba(e.luis), aprueba(e.maria), aprueba(e.jorge)],
  });

  async function conRutas(rutas: object[]): Promise<string> {
    const tipo = await crearTipo(admin);
    const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
      version: 1,
      etapas: [aprueba(e.luis)],
      rutas,
    });
    expect(respuesta.status).toBe(204);
    return tipo;
  }

  const total = async (id: string) => (await detalle(ana, id)).etapa?.total;

  it('CA2 y CA4: elige por importe en moneda base, con el límite inferior incluido', async () => {
    const tipo = await conRutas([rutaAlta()]);
    expect(await total(await enviada(ana, tipo, monto('999.99')))).toBe(1);
    expect(await total(await enviada(ana, tipo, monto('1000.00')))).toBe(3);
    const dolares = (valor: string) => monto(valor, { moneda: 'USD', tipoCambio: '4' });
    expect(await total(await enviada(ana, tipo, dolares('250.00')))).toBe(3);
    expect(await total(await enviada(ana, tipo, dolares('249.99')))).toBe(1);
  });

  it('CA1: combina área e importe y admite hasta cinco etapas', async () => {
    const cinco = [e.luis, e.maria, e.jorge, e.pedro, e.rosa].map((u) => aprueba(u));
    const tipo = await conRutas([{ ...rutaAlta(), areaIds: [e.areas.finanzas], etapas: cinco }]);
    expect(await total(await enviada(ana, tipo, monto('5000.00')))).toBe(1);
    const deRosa = await enviada(rosa, tipo, monto('5000.00'));
    expect((await detalle(rosa, deRosa)).etapa?.total).toBe(5);

    const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
      version: 2,
      etapas: [...cinco, aprueba(e.ana)],
    });
    expect([respuesta.status, respuesta.body.campo]).toEqual([422, 'etapas']);
  });

  it('CA2 y CA3: no admite solapamientos ni un flujo sin ruta por defecto', async () => {
    const tipo = await crearTipo(admin);
    const activar = (cuerpo: object) =>
      admin.put(`/tipos-solicitud/${tipo}/flujo`, { version: 1, ...cuerpo });

    const solapadas = await activar({
      etapas: [aprueba(e.luis)],
      rutas: [rutaAlta(), { ...rutaAlta(), nombre: 'Otra', importeDesde: '5000' }],
    });
    expect([solapadas.status, solapadas.body.campo]).toEqual([422, 'rutas']);
    expect((await activar({ etapas: [], rutas: [rutaAlta()] })).status).toBe(422);
    const ajena = await activar({
      etapas: [aprueba(e.luis)],
      rutas: [{ ...rutaAlta(), areaIds: [(await escenario(datos)).areas.finanzas] }],
    });
    expect(ajena.status).toBe(422);
  });

  it('CA5: simula la ruta sin activar nada', async () => {
    const tipo = await crearTipo(admin);
    const respuesta = await admin.post(`/tipos-solicitud/${tipo}/flujo/simular`, {
      etapas: [{ tipo: 'jefe_area' }],
      rutas: [rutaAlta()],
      solicitanteId: e.ana.id,
      importe: '300',
      moneda: 'USD',
      tipoCambio: '3.50',
    });
    expect(respuesta.status).toBe(200);
    const simulacion = respuesta.body as Simulacion;
    expect(simulacion).toMatchObject({ ruta: 'Importes altos', importeBase: '1050.00' });
    expect(simulacion.etapas.map((x) => x.aprobadores[0].id)).toEqual([
      e.luis.id,
      e.maria.id,
      e.jorge.id,
    ]);
    expect((await admin.get(`/tipos-solicitud/${tipo}`)).body.conFlujo).toBe(false);
    expect((await ana.post(`/tipos-solicitud/${tipo}/flujo/simular`, { etapas: [] })).status).toBe(
      403,
    );
  });

  it('al reenviar con otro importe se vuelve a elegir la ruta', async () => {
    const tipo = await conRutas([rutaAlta()]);
    const id = await enviada(ana, tipo, monto('100.00'));
    expect((await decidir(luis, id, 'observar', 'Revise el importe pedido')).status).toBe(204);
    const { version, asunto } = await detalle(ana, id);
    const guardada = await ana.put(`/solicitudes/${id}`, {
      version,
      asunto,
      valores: monto('2000.00'),
    });
    expect(guardada.status).toBe(200);
    const reenviada = await ana.post(`/solicitudes/${id}/reenviar`, {
      version: guardada.body.version as number,
    });
    expect(reenviada.status).toBe(204);
    expect(await total(id)).toBe(3);
  });
});

describe('HU-078 Calendario laboral', () => {
  const calendario = async () =>
    (await admin.get('/empresa/calendario')).body as {
      version: number;
      diasLaborables: number[];
      feriados: { fecha: string; nombre: string }[];
    };

  const guardar = async (diasLaborables: number[], feriados: object[]) =>
    admin.put('/empresa/calendario', {
      version: (await calendario()).version,
      diasLaborables,
      feriados,
    });

  const conPlazo = (dias: number) =>
    crearTipo(admin, { etapas: [{ ...aprueba(e.luis), plazoDias: dias }] });

  const venceEn = async (id: string) => (await detalle(ana, id)).etapa?.venceEn;
  /** Hora de Lima. */
  const lima = (texto: string) => new Date(`${texto}-05:00`);
  /** El lunes de la semana siguiente, para no depender del día en que corre. */
  const lunes = () => {
    let dia = sumarDias(hoy(), 1);
    while (new Date(`${dia}T00:00:00Z`).getUTCDay() !== 1) dia = sumarDias(dia, 1);
    return dia;
  };

  it('CA1: configura días laborables y feriados, solo con permiso', async () => {
    expect(await calendario()).toMatchObject({ diasLaborables: [1, 2, 3, 4, 5], feriados: [] });
    const feriado = { fecha: '2027-01-01', nombre: 'Año Nuevo' };
    expect((await guardar([1, 2, 3, 4, 5, 6], [feriado])).status).toBe(204);
    expect(await calendario()).toMatchObject({
      diasLaborables: [1, 2, 3, 4, 5, 6],
      feriados: [feriado],
    });
    expect((await guardar([], [])).status).toBe(422);
    expect((await guardar([1], [feriado, feriado])).status).toBe(422);
    expect((await ana.get('/empresa/calendario')).status).toBe(403);
    expect(
      (await admin.put('/empresa/calendario', { version: 1, diasLaborables: [1], feriados: [] }))
        .status,
    ).toBe(409);

    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/empresa/calendario')).body.feriados).toEqual([]);
  });

  it('CA2: los días no laborables y los feriados no consumen plazo', async () => {
    const dia = lunes();
    const viernes = sumarDias(dia, 4);
    expect(
      (await guardar([1, 2, 3, 4, 5], [{ fecha: sumarDias(dia, 7), nombre: 'Feriado' }])).status,
    ).toBe(204);
    const tipo = await conPlazo(1);

    await hasta(lima(`${viernes}T10:00:00`));
    const id = await enviada(ana, tipo);
    // Sábado, domingo y el lunes feriado no cuentan: vence el martes a la misma hora.
    expect(await venceEn(id)).toBe(lima(`${sumarDias(dia, 8)}T10:00:00`).toISOString());
  });

  it('CA3: un cambio de calendario mueve lo pendiente y no lo ya vencido', async () => {
    const dia = lunes();
    const tipo = await conPlazo(1);
    const corto = await crearTipo(admin, { etapas: [aprueba(e.luis, 1)] });

    await hasta(lima(`${dia}T09:00:00`));
    const vencida = await enviada(ana, corto);
    const vencidaEn = await venceEn(vencida);
    await hasta(lima(`${dia}T11:00:00`));
    const pendiente = await enviada(ana, tipo);
    expect(await venceEn(pendiente)).toBe(lima(`${sumarDias(dia, 1)}T11:00:00`).toISOString());

    const feriado = { fecha: sumarDias(dia, 1), nombre: 'Duelo' };
    expect((await guardar([1, 2, 3, 4, 5], [feriado])).status).toBe(204);
    expect(await venceEn(pendiente)).toBe(lima(`${sumarDias(dia, 2)}T11:00:00`).toISOString());
    expect(await venceEn(vencida)).toBe(vencidaEn);
  });

  it('no admite horas y días a la vez', async () => {
    const tipo = await crearTipo(admin);
    const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
      version: 1,
      etapas: [{ ...aprueba(e.luis, 24), plazoDias: 1 }],
    });
    expect(respuesta.status).toBe(422);
  });
});

describe('HU-064 Preferencias de notificación', () => {
  const preferencias = async (quien: Cliente) =>
    (await quien.get('/notificaciones/preferencias')).body as {
      evento: string;
      interna: boolean;
      correo: boolean;
      obligatorio: boolean;
    }[];

  const elegir = (quien: Cliente, evento: string, interna: boolean, correo: boolean) =>
    quien.put('/notificaciones/preferencias', { eventos: [{ evento, interna, correo }] });

  it('CA1: se respeta lo elegido por evento y canal', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    expect((await elegir(luis, 'por_aprobar', true, false)).status).toBe(204);
    expect((await elegir(ana, 'aprobada', false, true)).status).toBe(204);

    const id = await enviada(ana, tipo);
    expect(await avisos(luis, id)).toEqual(['por_aprobar']);
    expect(await correos(e.luis, id)).toEqual([]);

    await decidir(luis, id, 'aprobar');
    expect(await avisos(ana, id)).toEqual([]);
    expect(await correos(e.ana, id)).toHaveLength(1);

    const guardadas = await preferencias(ana);
    expect(guardadas.find((p) => p.evento === 'aprobada')).toMatchObject({
      interna: false,
      correo: true,
    });
    // Las de otra persona no cambian.
    expect(guardadas.find((p) => p.evento === 'por_aprobar')).toMatchObject({ correo: true });
  });

  it('CA1: con ambos canales apagados no se envía nada', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    await elegir(luis, 'por_aprobar', false, false);
    const id = await borrador(ana, tipo);
    const { version } = await detalle(ana, id);
    expect((await ana.post(`/solicitudes/${id}/enviar`, { version })).status).toBe(200);
    expect(await avisos(luis, id)).toEqual([]);
    expect(await correos(e.luis, id)).toEqual([]);
  });

  it('CA2: invitación, recuperación y avisos de seguridad no se desactivan', async () => {
    const obligatorias = (await preferencias(ana)).filter((p) => p.obligatorio);
    expect(obligatorias.map((p) => p.evento)).toEqual(['invitacion', 'recuperacion', 'seguridad']);
    for (const { evento } of obligatorias) {
      expect((await elegir(ana, evento, false, false)).status).toBe(422);
    }
    expect((await elegir(ana, 'inventado', false, false)).status).toBe(422);
  });
});
