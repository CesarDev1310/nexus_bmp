// R2, bloque 5: gastos administrativos (HU-031, HU-062) y su gasto ejecutado (HU-015).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ProcesosDeEmpresa } from '../src/modules/empresas';
import { TenantDb } from '../src/shared/base-de-datos';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
import {
  adjuntar,
  conectar,
  decidir,
  detalle,
  enviar,
  escenario,
  type Escenario,
  jefeDelArea,
  PDF,
  persona,
  trabajos,
} from './soporte/solicitudes';

interface Gasto {
  id: string;
  codigo: string | null;
  estado: string;
  fecha: string | null;
  version: number;
  importe: string | null;
  importeBase: string | null;
  categoria: { id: string; nombre: string } | null;
  tipo: string | null;
  area: { id: string; nombre: string } | null;
  duplicados: { id: string }[];
  acciones: { anular: boolean };
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let fina: UsuarioPrueba;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;
let finanzas: Cliente;

const habilitarGastos = (empresaId: string) =>
  datos.enEmpresa(
    empresaId,
    `UPDATE empresa SET modulos = modulos || '{gastos}'::text[] WHERE id = $1`,
    [empresaId],
  );

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await habilitarGastos(e.empresaId);
  fina = await persona(datos, e.empresaId, 'Fina', ['financiero', 'colaborador']);
  [admin, ana, luis, rosa, finanzas] = await Promise.all(
    [e.admin, e.ana, e.luis, e.rosa, fina].map((u) => conectar(app, u)),
  );
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function crear(cliente: Cliente, ruta: string, cuerpo: object): Promise<string> {
  const respuesta = await cliente.post(ruta, cuerpo);
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body.id as string;
}

interface Base {
  tipoId: string;
  tipoGasto: string;
  categoria: string;
  centro: string;
}

/** Catálogo, centro de costo y flujo del tipo del sistema. */
async function preparar(): Promise<Base> {
  const tipoGasto = await crear(admin, '/categorias-gasto', {
    clase: 'tipo',
    nombre: 'Operativos',
    activo: true,
  });
  const categoria = await crear(admin, '/categorias-gasto', {
    clase: 'categoria',
    nombre: 'Movilidad',
    tipoId: tipoGasto,
    activo: true,
  });
  const centro = await crear(admin, '/centros-costo', {
    codigo: 'CC-200',
    nombre: 'Administración',
    areaId: e.areas.operaciones,
    activo: true,
  });
  const lista = await admin.get('/tipos-solicitud');
  const tipo = (
    lista.body.elementos as { id: string; sistema: string | null; version: number }[]
  ).find((t) => t.sistema === 'gasto');
  if (!tipo) throw new Error('No existe el tipo de gasto');
  const activado = await admin.put(`/tipos-solicitud/${tipo.id}/flujo`, {
    version: tipo.version,
    etapas: [jefeDelArea],
  });
  expect(activado.status).toBe(204);
  return { tipoId: tipo.id, tipoGasto, categoria, centro };
}

const valores = (base: Base, extra: object = {}) => ({
  fecha: '2026-11-30',
  categoria: base.categoria,
  area: e.areas.finanzas,
  centro_costo: base.centro,
  proveedor: 'Taxis Lima SAC',
  comprobante: 'F001-123',
  importe: { monto: '150.50' },
  descripcion: 'Traslados de noviembre',
  ...extra,
});

async function borradorDeGasto(base: Base, extra: object = {}): Promise<string> {
  return crear(ana, '/solicitudes', {
    tipoId: base.tipoId,
    asunto: 'Movilidad de noviembre',
    valores: valores(base, extra),
  });
}

async function conComprobante(base: Base, extra: object = {}): Promise<string> {
  const id = await borradorDeGasto(base, extra);
  await adjuntar(ana, id, PDF, 'comprobante.pdf', { requisito: 'sustento' });
  await trabajos(app);
  return id;
}

async function aprobado(base: Base, extra: object = {}): Promise<string> {
  const id = await conComprobante(base, extra);
  await enviar(ana, id);
  expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  return id;
}

async function gasto(cliente: Cliente, id: string): Promise<Gasto> {
  const respuesta = await cliente.get(`/gastos/${id}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as Gasto;
}

async function intentar(cliente: Cliente, id: string) {
  const { version } = await detalle(cliente, id);
  return cliente.post(`/solicitudes/${id}/enviar`, { version });
}

describe('HU-031 gastos', () => {
  it('CA1: el catálogo lo mantiene quien administra, sin repetir nombres', async () => {
    const base = await preparar();
    const repetido = await admin.post('/categorias-gasto', {
      clase: 'tipo',
      nombre: 'operativos',
      activo: true,
    });
    expect(repetido.status).toBe(409);
    const sinTipo = await admin.post('/categorias-gasto', {
      clase: 'categoria',
      nombre: 'Peajes',
      activo: true,
    });
    expect(sinTipo.status).toBe(422);
    expect(
      (await ana.post('/categorias-gasto', { clase: 'tipo', nombre: 'Otros', activo: true }))
        .status,
    ).toBe(403);

    // Una categoría desactivada no admite gastos nuevos.
    const editada = await admin.put(`/categorias-gasto/${base.categoria}`, {
      version: 1,
      nombre: 'Movilidad',
      tipoId: base.tipoGasto,
      activo: false,
    });
    expect(editada.status).toBe(204);
    expect((await ana.get('/gastos/opciones')).body.categorias).toEqual([]);
    const rechazado = await intentar(ana, await conComprobante(base));
    expect([rechazado.status, rechazado.body.campo]).toEqual([422, 'categoria']);
  });

  it('CA2: fecha no futura, importe positivo, moneda extranjera y comprobante', async () => {
    const base = await preparar();
    const futura = await intentar(ana, await conComprobante(base, { fecha: '2026-12-20' }));
    expect([futura.status, futura.body.campo]).toEqual([422, 'fecha']);
    const cero = await intentar(ana, await conComprobante(base, { importe: { monto: '0' } }));
    expect([cero.status, cero.body.campo]).toEqual([422, 'importe']);
    const sinSustento = await intentar(ana, await borradorDeGasto(base));
    expect([sinSustento.status, sinSustento.body.campo]).toEqual([422, 'adjuntos']);

    const dolares = { monto: '10.00', moneda: 'USD', tipoCambio: '3.75' };
    const id = await conComprobante(base, { importe: dolares });
    // El borrador ya se ve en gastos, solo para su autor.
    expect((await gasto(ana, id)).estado).toBe('Borrador');
    expect((await rosa.get('/gastos')).body.total).toBe(0);
    expect((await rosa.get(`/gastos/${id}`)).status).toBe(404);

    await enviar(ana, id);
    const enviado = await gasto(ana, id);
    expect(enviado).toMatchObject({
      estado: 'En revisión',
      fecha: '2026-11-30',
      importe: '10.00',
      importeBase: '37.50',
      categoria: { nombre: 'Movilidad' },
      tipo: 'Operativos',
      area: { nombre: 'Finanzas' },
    });
    expect(enviado.codigo).toBeTruthy();
  });

  it('CA3 y CA4: avisa de posibles duplicados y conserva el historial', async () => {
    const base = await preparar();
    const primero = await aprobado(base);
    const segundo = await conComprobante(base, { proveedor: 'TAXIS LIMA SAC' });
    expect((await gasto(ana, segundo)).duplicados.map((d) => d.id)).toEqual([primero]);

    await enviar(ana, segundo);
    // Quien decide lee el aviso.
    expect((await gasto(luis, segundo)).duplicados).toHaveLength(1);
    expect((await decidir(luis, segundo, 'observar', 'Falta el detalle')).status).toBe(204);
    expect((await gasto(ana, segundo)).estado).toBe('Observado');

    const observado = await detalle(ana, segundo);
    const guardado = await ana.put(`/solicitudes/${segundo}`, {
      version: observado.version,
      asunto: observado.asunto,
      valores: valores(base, { comprobante: 'F001-124' }),
    });
    expect(guardado.status).toBe(200);
    const { version } = await detalle(ana, segundo);
    expect((await ana.post(`/solicitudes/${segundo}/reenviar`, { version })).status).toBe(204);
    expect(await gasto(ana, segundo)).toMatchObject({ estado: 'En revisión', duplicados: [] });
    expect((await decidir(luis, segundo, 'rechazar', 'No corresponde')).status).toBe(204);
    expect((await gasto(ana, segundo)).estado).toBe('Rechazado');
    expect((await detalle(ana, segundo)).eventos.map((x) => x.tipo)).toEqual(
      expect.arrayContaining(['envio', 'observacion', 'reenvio', 'rechazo']),
    );
  });

  it('sin el módulo de gastos no hay tipo de gasto ni registros', async () => {
    const otra = await escenario(datos);
    const sinModulo = await conectar(app, otra.admin);
    const tipos = (await sinModulo.get('/tipos-solicitud')).body.elementos as {
      sistema: string | null;
    }[];
    expect(tipos.some((t) => t.sistema === 'gasto')).toBe(false);
    expect((await sinModulo.get('/gastos')).status).toBe(403);
  });
});

describe('HU-062 aprobación y anulación', () => {
  it('lo aprobado no se edita ni se cierra: se anula con motivo y permiso especial', async () => {
    const base = await preparar();
    const id = await conComprobante(base);
    await enviar(ana, id);

    // En revisión no existe la anulación administrativa de las solicitudes.
    const enRevision = await detalle(admin, id);
    expect(enRevision.acciones.anular).toBe(false);
    const anulacion = await admin.post(`/solicitudes/${id}/anular`, {
      version: enRevision.version,
      motivo: 'x',
    });
    expect(anulacion.body.codigo).toBe('NO_APLICA_A_UN_GASTO');

    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    const aprobada = await detalle(ana, id);
    const edicion = await ana.put(`/solicitudes/${id}`, {
      version: aprobada.version,
      asunto: 'Otro',
      valores: valores(base),
    });
    expect(edicion.status).toBe(409);
    const cierre = await admin.post(`/solicitudes/${id}/cerrar`, { version: aprobada.version });
    expect(cierre.body.codigo).toBe('NO_APLICA_A_UN_GASTO');

    const { version, acciones } = await gasto(finanzas, id);
    expect(acciones.anular).toBe(true);
    expect((await gasto(ana, id)).acciones.anular).toBe(false);
    const motivo = 'Pagado dos veces';
    expect((await ana.post(`/gastos/${id}/anulacion`, { version, motivo })).status).toBe(403);
    expect((await finanzas.post(`/gastos/${id}/anulacion`, { version })).status).toBe(422);
    expect((await finanzas.post(`/gastos/${id}/anulacion`, { version, motivo })).status).toBe(204);
    expect((await gasto(ana, id)).estado).toBe('Anulado');
    expect((await detalle(ana, id)).eventos.at(-1)).toMatchObject({
      tipo: 'anulacion',
      comentario: motivo,
    });
    const acciones2 = (await datos.eventos(e.empresaId, fina.id)).map((x) => x.accion);
    expect(acciones2).toContain('gasto.anulacion');
  });
});

describe('HU-015 y HU-083: gasto ejecutado y reporte', () => {
  it('solo cuenta lo aprobado, y el reporte respeta el permiso y el filtro', async () => {
    const base = await preparar();
    await aprobado(base);
    await aprobado(base, { comprobante: 'F001-200', importe: { monto: '49.50' } });
    const abierto = await conComprobante(base, { comprobante: 'F001-300' });
    await enviar(ana, abierto);

    const indicadores = await finanzas.get('/gastos/indicadores');
    expect(indicadores.body).toMatchObject({
      moneda: 'PEN',
      total: '200.00',
      porMes: [{ nombre: '2026-11', total: '200.00' }],
      porArea: [{ nombre: 'Finanzas', total: '200.00' }],
      porCategoria: [{ nombre: 'Movilidad', total: '200.00' }],
    });
    const diciembre = await finanzas.get('/gastos/indicadores?desde=2026-12-01');
    expect(diciembre.body.total).toBe('0.00');
    expect((await ana.get('/gastos/indicadores')).status).toBe(403);

    const csv = await finanzas.post('/gastos/exportar', { formato: 'csv', estado: 'Aprobado' });
    expect(csv.status).toBe(200);
    const lineas = csv.text.trim().split('\r\n');
    expect(lineas).toHaveLength(3);
    expect(lineas[0]).toContain('Centro de costo');
    expect(lineas[1]).toContain('Movilidad');
    expect((await ana.post('/gastos/exportar', { formato: 'csv' })).status).toBe(403);

    // HU-006 CA3: el gasto abierto cuenta para deshabilitar el módulo.
    const abiertos = await app
      .get(TenantDb)
      .enEmpresa(e.empresaId, (trx) => app.get(ProcesosDeEmpresa).abiertos(trx, 'gastos'));
    expect(abiertos).toBe(1);

    const otra = await escenario(datos);
    await habilitarGastos(otra.empresaId);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/gastos')).body.total).toBe(0);
    expect((await ajeno.get(`/gastos/${abierto}`)).status).toBe(404);
  });
});
