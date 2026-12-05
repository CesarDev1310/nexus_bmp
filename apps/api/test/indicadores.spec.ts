// R2, bloque 3: filtros del panel (HU-016) e indicadores de aprobación (HU-043).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { diaEn, sumarDias } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import { ingresarConMfa } from './soporte/identidad';
import {
  aprueba,
  conectar,
  crearTipo,
  decidir,
  detalle,
  enviada,
  escenario,
  type Escenario,
} from './soporte/solicitudes';

interface Indicador {
  decididas: number;
  promedioHoras: number | null;
  medianaHoras: number | null;
  enPlazo: number;
  medibles: number;
  cumplimiento: number | null;
}

interface Indicadores {
  actualizado: string;
  total: Indicador;
  porTipo: (Indicador & { id: string; nombre: string })[];
  porArea: (Indicador & { id: string; nombre: string })[];
  porAprobador: (Indicador & { id: string; nombre: string })[];
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;
let jorge: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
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
  jorge = await conectar(app, e.jorge);
}

async function pasan(horas: number): Promise<void> {
  reloj.avanzar(horas * 3600);
  await conectarTodos();
}

const indicadores = async (quien: Cliente, consulta = '') => {
  const respuesta = await quien.get(`/solicitudes/indicadores${consulta}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as Indicadores;
};

const resumen = async (quien: Cliente, consulta = '') =>
  (await quien.get(`/solicitudes/resumen${consulta}`)).body as Record<string, number> & {
    actualizado: string;
  };

const listado = async (quien: Cliente, consulta: string) =>
  ((await quien.get(`/solicitudes${consulta}`)).body as { total: number }).total;

describe('HU-016 Filtros del panel', () => {
  it('CA1 y CA2: periodo, área y estado dan las mismas cifras que el listado', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const hoy = diaEn('America/Lima', reloj.ahora());
    const aprobada = await enviada(ana, tipo);
    await enviada(ana, tipo);
    await enviada(rosa, tipo);
    expect((await decidir(luis, aprobada, 'aprobar')).status).toBe(204);

    const area = `areaId=${e.areas.operaciones}`;
    const periodo = `desde=${hoy}&hasta=${hoy}`;
    const delArea = await resumen(admin, `?${area}&${periodo}`);
    expect(delArea).toMatchObject({ total: 2, pendientes: 1, aprobadas: 1 });
    expect(await listado(admin, `?${area}&${periodo}`)).toBe(delArea.total);
    expect(await listado(admin, `?${area}&${periodo}&estado=Aprobada`)).toBe(delArea.aprobadas);

    expect(await resumen(luis)).toMatchObject({ porAprobar: 2 });
    expect(await resumen(luis, `?${area}`)).toMatchObject({ porAprobar: 1 });
    expect(await resumen(luis, '?estado=Aprobada')).toMatchObject({ porAprobar: 0 });
    expect(await resumen(admin, '?estado=Aprobada')).toMatchObject({
      total: 1,
      aprobadas: 1,
      pendientes: 0,
    });

    const manana = sumarDias(hoy, 1);
    expect(await resumen(admin, `?desde=${manana}`)).toMatchObject({ total: 0 });
  });

  it('CA3: informa cuándo se calculó y valida los filtros', async () => {
    expect((await resumen(admin)).actualizado).toBe(reloj.ahora().toISOString());
    expect((await admin.get('/solicitudes/resumen?desde=ayer')).status).toBe(422);
    expect((await admin.get('/solicitudes/resumen?otro=1')).status).toBe(422);
  });
});

describe('HU-043 Indicadores de aprobación', () => {
  it('CA1 y CA2: tiempos y cumplimiento por tipo, área y aprobador', async () => {
    expect((await indicadores(admin)).total).toMatchObject({
      decididas: 0,
      promedioHoras: null,
      medianaHoras: null,
      cumplimiento: null,
    });
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 10)] });
    const finanzas = await crearTipo(admin, { etapas: [aprueba(e.jorge, 10)] });
    const rapida = await enviada(ana, tipo);
    const lenta = await enviada(ana, tipo);
    await enviada(rosa, finanzas); // quedará vencida sin decidir

    await pasan(2);
    expect((await decidir(luis, rapida, 'aprobar')).status).toBe(204);
    await pasan(18);
    expect((await decidir(luis, lenta, 'rechazar', 'No procede')).status).toBe(204);

    const todo = await indicadores(admin);
    expect(todo.total).toMatchObject({
      decididas: 2,
      promedioHoras: 11,
      medianaHoras: 11,
      enPlazo: 1,
      medibles: 3,
    });
    expect(todo.porTipo.find((f) => f.id === tipo)).toMatchObject({ cumplimiento: 0.5 });
    expect(todo.porTipo.find((f) => f.id === finanzas)).toMatchObject({
      decididas: 0,
      promedioHoras: null,
      cumplimiento: 0,
    });
    expect(todo.porArea.map((f) => f.nombre)).toEqual(['Finanzas', 'Operaciones']);
    expect(todo.porAprobador.find((f) => f.id === e.luis.id)).toMatchObject({ decididas: 2 });
    expect(todo.porAprobador.find((f) => f.id === e.jorge.id)).toMatchObject({ medibles: 1 });

    const filtrado = await indicadores(admin, `?areaId=${e.areas.finanzas}`);
    expect(filtrado.total).toMatchObject({ decididas: 0, medibles: 1 });
    expect((await indicadores(admin, '?desde=2099-01-01')).total.medibles).toBe(0);
  });

  it('CA3: no cuentan las canceladas ni el tiempo suspendido', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const cancelada = await enviada(ana, tipo);
    const viva = await enviada(ana, tipo);
    await pasan(1);
    const { version } = await detalle(admin, cancelada);
    const anulada = await admin.post(`/solicitudes/${cancelada}/anular`, {
      version,
      motivo: 'Ya no se necesita',
    });
    expect(anulada.status).toBe(204);

    const { correo, secreto } = await datos.superadmin();
    const cambiar = async (estado: string) => {
      const plataforma = new Cliente(app);
      await ingresarConMfa(plataforma, correo, secreto, reloj);
      const respuesta = await plataforma.post(`/plataforma/empresas/${e.empresaId}/estado`, {
        estado,
        motivo: 'Prueba',
      });
      expect(respuesta.status).toBeLessThan(300);
    };
    await cambiar('Suspendida');
    reloj.avanzar(48 * 3600);
    await cambiar('Activa');
    await pasan(2);
    expect((await decidir(luis, viva, 'aprobar')).status).toBe(204);

    const { total } = await indicadores(admin);
    expect(total).toMatchObject({ decididas: 1, promedioHoras: 3, cumplimiento: null });
  });

  it('exige permiso de reportes, limita al área y no cruza empresas', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 24)] });
    const finanzas = await crearTipo(admin, { etapas: [aprueba(e.jorge, 24)] });
    const una = await enviada(ana, tipo);
    const otraArea = await enviada(rosa, finanzas);
    expect((await decidir(luis, una, 'aprobar')).status).toBe(204);
    expect((await decidir(jorge, otraArea, 'aprobar')).status).toBe(204);

    expect((await ana.get('/solicitudes/indicadores')).status).toBe(403);
    await datos.asignarRol(e.luis, 'colaborador', 'jefe_area');
    luis = await conectar(app, e.luis);
    const delJefe = await indicadores(luis);
    expect(delJefe.total.decididas).toBe(1);
    expect(delJefe.porArea.map((f) => f.nombre)).toEqual(['Operaciones']);
    expect((await indicadores(luis, `?areaId=${e.areas.finanzas}`)).total.decididas).toBe(0);

    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await indicadores(ajeno, `?tipoId=${tipo}`)).total.decididas).toBe(0);
    expect((await indicadores(ajeno)).total.decididas).toBe(0);
  });
});
