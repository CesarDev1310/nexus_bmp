// R3, bloque 4: rendiciones (HU-032), presupuestos (HU-033) y vencimientos (HU-035).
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

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let fina: UsuarioPrueba;
let gema: UsuarioPrueba;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;
let finanzas: Cliente;
let gerente: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET modulos = modulos || '{gastos}'::text[] WHERE id = $1`,
    [e.empresaId],
  );
  fina = await persona(datos, e.empresaId, 'Fina', ['financiero', 'colaborador']);
  gema = await persona(datos, e.empresaId, 'Gema', ['gerente', 'colaborador']);
  [admin, ana, luis, rosa, finanzas, gerente] = await Promise.all(
    [e.admin, e.ana, e.luis, e.rosa, fina, gema].map((u) => conectar(app, u)),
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
  gasto: string;
  rendicion: string;
  categoria: string;
  centro: string;
}

async function preparar(): Promise<Base> {
  const tipo = await crear(admin, '/categorias-gasto', {
    clase: 'tipo',
    nombre: 'Operativos',
    activo: true,
  });
  const categoria = await crear(admin, '/categorias-gasto', {
    clase: 'categoria',
    nombre: 'Movilidad',
    tipoId: tipo,
    activo: true,
  });
  const centro = await crear(admin, '/centros-costo', {
    codigo: 'CC-200',
    nombre: 'Administración',
    areaId: e.areas.operaciones,
    activo: true,
  });
  const lista = (await admin.get('/tipos-solicitud')).body.elementos as {
    id: string;
    sistema: string | null;
    version: number;
  }[];
  const ids: Record<string, string> = {};
  for (const sistema of ['gasto', 'rendicion']) {
    const encontrado = lista.find((t) => t.sistema === sistema);
    if (!encontrado) throw new Error(`No existe el tipo de ${sistema}`);
    const activado = await admin.put(`/tipos-solicitud/${encontrado.id}/flujo`, {
      version: encontrado.version,
      etapas: [jefeDelArea],
    });
    expect(activado.status).toBe(204);
    ids[sistema] = encontrado.id;
  }
  return { gasto: ids.gasto, rendicion: ids.rendicion, categoria, centro };
}

const valores = (base: Base, extra: object = {}) => ({
  fecha: '2026-11-30',
  categoria: base.categoria,
  area: e.areas.finanzas,
  centro_costo: base.centro,
  proveedor: 'Taxis Lima SAC',
  comprobante: 'F001-1',
  importe: { monto: '150.50' },
  descripcion: 'Traslados de noviembre',
  ...extra,
});

async function gasto(
  base: Base,
  extra: object = {},
  asunto = 'Movilidad',
  autor = ana,
): Promise<string> {
  const id = await crear(autor, '/solicitudes', {
    tipoId: base.gasto,
    asunto,
    valores: valores(base, extra),
  });
  await adjuntar(autor, id, PDF, 'comprobante.pdf', { requisito: 'sustento' });
  await trabajos(app);
  return id;
}

const lista = (...gastos: string[]) => ({
  descripcion: 'Gastos del viaje',
  gastos: gastos.map((g) => ({ gasto: g })),
});

const rendicion = (base: Base, ...gastos: string[]) =>
  crear(ana, '/solicitudes', {
    tipoId: base.rendicion,
    asunto: 'Rendición de noviembre',
    valores: lista(...gastos),
  });

async function intentar(cliente: Cliente, id: string) {
  const { version } = await detalle(cliente, id);
  return cliente.post(`/solicitudes/${id}/enviar`, { version });
}

const estadoDe = async (id: string) => (await detalle(ana, id)).estado;

const verRendicion = async (cliente: Cliente, id: string) => {
  const respuesta = await cliente.get(`/gastos/rendiciones/${id}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as {
    estado: string;
    total: string;
    gastos: { id: string; estado: string; codigo: string | null }[];
  };
};

const rendibles = async (cliente: Cliente, consulta = '') =>
  ((await cliente.get(`/gastos/rendibles${consulta}`)).body as { id: string }[]).map((g) => g.id);

const avisos = (tipo: string) =>
  datos.enEmpresa<{ usuario_id: string; titulo: string }>(
    e.empresaId,
    'SELECT usuario_id, titulo FROM notificacion WHERE empresa_id = $1 AND tipo = $2 ORDER BY titulo',
    [e.empresaId, tipo],
  );

describe('HU-032 rendiciones', () => {
  it('CA1 a CA3: agrupa gastos completos, suma en moneda base y los lleva consigo', async () => {
    const base = await preparar();
    const uno = await gasto(base);
    const dos = await gasto(base, {
      comprobante: 'F001-2',
      importe: { monto: '10.00', moneda: 'USD', tipoCambio: '3.75' },
    });
    expect((await rendibles(ana)).sort()).toEqual([uno, dos].sort());

    const id = await rendicion(base, uno, dos);
    // Retenidos desde el borrador: no se envían solos.
    const solo = await intentar(ana, uno);
    expect([solo.status, solo.body.codigo]).toEqual([409, 'EN_RENDICION']);
    expect((await detalle(ana, uno)).acciones.enviar).toBe(false);
    expect(await rendibles(ana)).toEqual([]);
    expect((await rendibles(ana, `?rendicionId=${id}`)).length).toBe(2);
    expect((await ana.get(`/gastos/${uno}`)).body.rendicion).toMatchObject({ id });
    const abiertas = await app
      .get(TenantDb, { strict: false })
      .enEmpresa(e.empresaId, (trx) => app.get(ProcesosDeEmpresa).abiertos(trx, 'gastos'));
    expect(abiertas).toBe(3);

    await enviar(ana, id);
    const enviada = await detalle(ana, id);
    expect(enviada.valores.total).toMatchObject({ monto: '188.00', moneda: 'PEN' });
    const vista = await verRendicion(luis, id);
    expect(vista.total).toBe('188.00');
    expect(vista.gastos.map((g) => g.estado)).toEqual(['En revisión', 'En revisión']);
    expect(vista.gastos.every((g) => g.codigo)).toBe(true);

    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    expect([await estadoDe(uno), await estadoDe(dos)]).toEqual(['Aprobada', 'Aprobada']);
    expect((await finanzas.get('/gastos/indicadores')).body).toBeTruthy();
  });

  it('CA1 y CA2: rechaza gastos incompletos, ajenos, repetidos o ya enviados', async () => {
    const base = await preparar();
    const sinSustento = await crear(ana, '/solicitudes', {
      tipoId: base.gasto,
      asunto: 'Sin comprobante',
      valores: valores(base, { comprobante: 'F001-9' }),
    });
    const incompleta = await intentar(ana, await rendicion(base, sinSustento));
    expect([incompleta.status, incompleta.body.campo]).toEqual([422, 'gastos']);
    expect(incompleta.body.mensaje).toContain('Sin comprobante');

    const ajeno = await gasto(base, { comprobante: 'F001-8' }, 'De Rosa', rosa);
    const deOtro = await ana.post('/solicitudes', {
      tipoId: base.rendicion,
      asunto: 'Ajena',
      valores: lista(ajeno),
    });
    expect([deOtro.status, deOtro.body.campo]).toEqual([422, 'gastos']);

    const uno = await gasto(base);
    const repetido = await gasto(base, {}, 'La misma factura');
    const doble = await intentar(ana, await rendicion(base, uno, repetido));
    expect([doble.status, doble.body.mensaje]).toEqual([
      422,
      expect.stringContaining('ya está en una rendición'),
    ]);

    const otra = await ana.post('/solicitudes', {
      tipoId: base.rendicion,
      asunto: 'Otra',
      valores: lista(uno),
    });
    expect([otra.status, otra.body.codigo]).toEqual([409, 'GASTO_EN_OTRA_RENDICION']);

    const enviado = await gasto(base, { comprobante: 'F001-7' });
    await enviar(ana, enviado);
    const tarde = await ana.post('/solicitudes', {
      tipoId: base.rendicion,
      asunto: 'Tarde',
      valores: lista(enviado),
    });
    expect([tarde.status, tarde.body.campo]).toEqual([422, 'gastos']);
  });

  it('CA4 y CA6: quitar o rechazar libera; observar acompaña', async () => {
    const base = await preparar();
    const uno = await gasto(base);
    const dos = await gasto(base, { comprobante: 'F001-2' });
    const id = await rendicion(base, uno, dos);

    const borrador = await detalle(ana, id);
    const guardado = await ana.put(`/solicitudes/${id}`, {
      version: borrador.version,
      asunto: borrador.asunto,
      valores: lista(uno),
    });
    expect(guardado.status).toBe(200);
    expect(await rendibles(ana)).toEqual([dos]);

    await enviar(ana, id);
    expect((await decidir(luis, id, 'observar', 'Revisa el importe')).status).toBe(204);
    expect(await estadoDe(uno)).toBe('Observada');
    const { version } = await detalle(ana, id);
    const reenvio = await ana.post(`/solicitudes/${id}/reenviar`, {
      version,
      respuesta: 'El importe es el del comprobante',
    });
    expect([reenvio.status, reenvio.body.mensaje]).toEqual([204, undefined]);
    expect(await estadoDe(uno)).toBe('En revisión');

    expect((await decidir(luis, id, 'rechazar', 'No procede')).status).toBe(204);
    expect(await estadoDe(uno)).toBe('Borrador');
    expect((await rendibles(ana)).sort()).toEqual([uno, dos].sort());
    // La rechazada conserva lo que tuvo.
    expect((await verRendicion(ana, id)).gastos.map((g) => g.id)).toEqual([uno]);
    // Ya libre, el gasto sigue su propio camino con el mismo código.
    const antes = (await detalle(ana, uno)).codigo;
    expect(await enviar(ana, uno)).toBe(antes);
  });

  it('CA5: anular un gasto aprobado baja el total de su rendición', async () => {
    const base = await preparar();
    const uno = await gasto(base);
    const dos = await gasto(base, { comprobante: 'F001-2', importe: { monto: '49.50' } });
    const id = await rendicion(base, uno, dos);
    await enviar(ana, id);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);

    const { version } = (await finanzas.get(`/gastos/${dos}`)).body as { version: number };
    const anulacion = await finanzas.post(`/gastos/${dos}/anulacion`, {
      version,
      motivo: 'Duplicado',
    });
    expect(anulacion.status).toBe(204);
    expect((await verRendicion(ana, id)).total).toBe('150.50');
    expect((await detalle(ana, id)).eventos.at(-1)).toMatchObject({ tipo: 'anulacion' });
  });
});

describe('HU-033 presupuestos', () => {
  const datosDe = (base: Base, monto = '200.00', periodo = '2026-11') => ({
    periodo,
    areaId: e.areas.finanzas,
    categoriaId: base.categoria,
    monto,
  });

  interface Presupuesto {
    id: string;
    estado: string;
    version: number;
    monto: string;
    ejecutado: string;
    saldo: string;
    porcentaje: string | null;
    sobregiro: boolean;
    acciones: { aprobar: boolean; editar: boolean };
  }

  const listar = async (cliente: Cliente, consulta = '') => {
    const respuesta = await cliente.get(`/presupuestos${consulta}`);
    expect(respuesta.status).toBe(200);
    return respuesta.body.elementos as Presupuesto[];
  };

  const aprobarPresupuesto = async (id: string, version = 1) => {
    const respuesta = await gerente.post(`/presupuestos/${id}/aprobacion`, { version });
    expect(respuesta.status).toBe(204);
  };

  async function gastar(base: Base, comprobante: string, monto: string): Promise<string> {
    const id = await gasto(base, { comprobante, importe: { monto } });
    await enviar(ana, id);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    return id;
  }

  it('CA1: lo prepara Finanzas, lo aprueba el Gerente y no se duplica', async () => {
    const base = await preparar();
    expect((await ana.post('/presupuestos', datosDe(base))).status).toBe(403);
    expect((await gerente.post('/presupuestos', datosDe(base))).status).toBe(403);
    const id = await crear(finanzas, '/presupuestos', datosDe(base));
    expect((await finanzas.post('/presupuestos', datosDe(base))).body.codigo).toBe(
      'PRESUPUESTO_DUPLICADO',
    );
    const mal = await finanzas.post('/presupuestos', datosDe(base, '10', '2026-13'));
    expect([mal.status, mal.body.campo]).toEqual([422, 'periodo']);
    expect((await finanzas.post(`/presupuestos/${id}/aprobacion`, { version: 1 })).status).toBe(
      403,
    );
    expect((await listar(gerente))[0].acciones.aprobar).toBe(true);
    await aprobarPresupuesto(id);

    // Lo aprobado cambia con una versión nueva que se vuelve a aprobar.
    const directo = await finanzas.put(`/presupuestos/${id}`, { version: 2, monto: '300' });
    expect(directo.body.codigo).toBe('ESTADO_CAMBIADO');
    const nueva = await crear(finanzas, `/presupuestos/${id}/reemplazo`, {
      version: 2,
      monto: '300',
    });
    await aprobarPresupuesto(nueva);
    expect((await listar(finanzas)).map((p) => [p.monto, p.estado]).sort()).toEqual([
      ['200.00', 'Reemplazado'],
      ['300.00', 'Aprobado'],
    ]);
    const historial = (await finanzas.get(`/presupuestos/${id}/historial`)).body as {
      accion: string;
    }[];
    expect(historial.map((h) => h.accion)).toEqual(['creacion', 'aprobacion', 'reemplazo']);
    const acciones = (await datos.eventos(e.empresaId, gema.id)).map((x) => x.accion);
    expect(acciones).toContain('presupuesto.aprobacion');
  });

  it('CA2 a CA4: ejecutado, saldo, sobregiro y un aviso por cada umbral cruzado', async () => {
    const base = await preparar();
    const id = await crear(finanzas, '/presupuestos', datosDe(base));
    await aprobarPresupuesto(id);
    const anual = await crear(finanzas, '/presupuestos', datosDe(base, '10000', '2026'));
    await aprobarPresupuesto(anual);

    await gastar(base, 'F001-1', '100.00');
    expect(await avisos('desviacion')).toEqual([]);
    await gastar(base, 'F001-2', '70.00');
    const al80 = await avisos('desviacion');
    expect(al80.map((a) => a.usuario_id).sort()).toEqual([fina.id, e.jorge.id].sort());
    expect(al80[0].titulo).toContain('80 %');

    await gastar(base, 'F001-3', '10.00');
    expect(await avisos('desviacion')).toHaveLength(2);
    const exceso = await gastar(base, 'F001-4', '40.00');
    expect(await avisos('desviacion')).toHaveLength(4);

    const [mensual] = await listar(finanzas, '?periodo=2026-11');
    expect(mensual).toMatchObject({
      ejecutado: '220.00',
      saldo: '-20.00',
      porcentaje: '110.0',
      sobregiro: true,
    });
    const delAnio = (await listar(finanzas, '?periodo=2026')).find((p) => p.id === anual);
    expect(delAnio).toMatchObject({ ejecutado: '220.00', sobregiro: false });

    const { version } = (await finanzas.get(`/gastos/${exceso}`)).body as { version: number };
    await finanzas.post(`/gastos/${exceso}/anulacion`, { version, motivo: 'Error' });
    expect((await listar(finanzas, '?periodo=2026-11'))[0].ejecutado).toBe('180.00');
    // Tras bajar, volver a cruzar el 100 % avisa otra vez.
    await gastar(base, 'F001-5', '30.00');
    expect(await avisos('desviacion')).toHaveLength(6);
  });

  it('CA3: umbrales configurables; CA5: alcance por área y exportación', async () => {
    const base = await preparar();
    const id = await crear(finanzas, '/presupuestos', datosDe(base));
    await aprobarPresupuesto(id);
    await gastar(base, 'F001-1', '100.00');
    expect((await finanzas.put('/presupuestos/umbrales', { umbrales: [0] })).status).toBe(422);
    expect((await finanzas.put('/presupuestos/umbrales', { umbrales: [90, 50] })).status).toBe(204);
    expect((await finanzas.get('/presupuestos')).body.umbrales).toEqual([50, 90]);
    expect((await avisos('desviacion')).map((a) => a.titulo)[0]).toContain('50 %');

    // Sin permiso de gastos de toda la empresa, solo las áreas propias.
    expect((await listar(luis)).length).toBe(0);
    const jorge = await conectar(app, e.jorge);
    expect(await listar(jorge)).toEqual([]);

    const archivo = await finanzas.descargar('/presupuestos/exportar', { formato: 'csv' });
    expect(archivo.status).toBe(200);
    const texto = (archivo.body as Buffer).toString('utf8');
    expect(texto).toContain('Finanzas');
    expect(texto).toContain('Movilidad');

    const otra = await escenario(datos);
    await datos.enEmpresa(
      otra.empresaId,
      `UPDATE empresa SET modulos = modulos || '{gastos}'::text[] WHERE id = $1`,
      [otra.empresaId],
    );
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get(`/presupuestos/${id}/historial`)).status).toBe(404);
  });
});

describe('HU-035 vencimiento de documentos', () => {
  interface Documento {
    version: number;
    venceEl: string | null;
    anticipacionDias: number;
    responsables: string[];
  }

  async function subir(sensible = false): Promise<string> {
    const respuesta = await admin.adjuntar('post', '/documentos', PDF, 'licencia.pdf', {
      nombre: 'Licencia municipal',
      categoria: 'Permisos',
      entidadTipo: 'empresa',
      sensible: String(sensible),
    });
    expect(respuesta.status).toBe(201);
    return respuesta.body.id as string;
  }

  const ver = async (id: string) => (await admin.get(`/documentos/${id}`)).body as Documento;

  const fijar = async (id: string, cambios: object) =>
    admin.put(`/documentos/${id}/vencimiento`, { version: (await ver(id)).version, ...cambios });

  it('CA1 y CA2: avisa una vez al acercarse y otra al vencer; renovar reinicia', async () => {
    const id = await subir();
    expect(await ver(id)).toMatchObject({ venceEl: null, anticipacionDias: 30, responsables: [] });
    const sinNadie = await fijar(id, { venceEl: '2027-01-20' });
    expect([sinNadie.status, sinNadie.body.campo]).toEqual([422, 'responsables']);
    const opciones = (await admin.get('/documentos/responsables')).body as { id: string }[];
    expect(opciones.map((o) => o.id)).toContain(e.rosa.id);

    expect((await fijar(id, { venceEl: '2027-01-20', responsables: [e.rosa.id] })).status).toBe(
      204,
    );
    await trabajos(app);
    expect(await avisos('documento_por_vencer')).toEqual([]);

    // Acortar la espera no reinicia nada: entra en la anticipación.
    expect(
      (await fijar(id, { venceEl: '2027-01-20', anticipacionDias: 60, responsables: [e.rosa.id] }))
        .status,
    ).toBe(204);
    await trabajos(app);
    await trabajos(app);
    const primero = await avisos('documento_por_vencer');
    expect(primero).toEqual([
      { usuario_id: e.rosa.id, titulo: 'El documento "Licencia municipal" vence el 2027-01-20' },
    ]);

    // Renovar: fecha nueva, avisos nuevos. Lo ya vencido avisa solo como vencido.
    expect((await fijar(id, { venceEl: '2026-12-01', responsables: [e.rosa.id] })).status).toBe(
      204,
    );
    await trabajos(app);
    await trabajos(app);
    const todos = await avisos('documento_por_vencer');
    expect(todos).toHaveLength(2);
    expect(todos.map((a) => a.titulo)).toContain(
      'El documento "Licencia municipal" venció el 2026-12-01',
    );

    expect((await fijar(id, { venceEl: null })).status).toBe(204);
    expect(await ver(id)).toMatchObject({ venceEl: null, responsables: [] });
  });

  it('solo quien edita lo configura, y el nombre sensible no viaja en el aviso', async () => {
    const id = await subir(true);
    const cuerpo = { version: 1, venceEl: '2026-12-05', responsables: [e.rosa.id] };
    expect([403, 404]).toContain((await ana.put(`/documentos/${id}/vencimiento`, cuerpo)).status);
    const ajeno = await fijar(id, { venceEl: '2026-12-05', responsables: [id] });
    expect([ajeno.status, ajeno.body.campo]).toEqual([422, 'responsables']);
    expect((await admin.put(`/documentos/${id}/vencimiento`, cuerpo)).status).toBe(204);
    await trabajos(app);
    expect((await avisos('documento_por_vencer'))[0].titulo).toBe(
      'Un documento sensible vence el 2026-12-05',
    );
  });
});
