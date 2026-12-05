// R2, bloque 4: centros de costo (HU-061), proveedores (HU-023), solicitudes de compra
// (HU-024) y órdenes de compra (HU-025).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ProcesosDeEmpresa } from '../src/modules/empresas';
import { TenantDb } from '../src/shared/base-de-datos';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
import {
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

interface Linea {
  id?: string;
  lineaSolicitud: string;
  descripcion: string;
  cantidad: string;
  total: string;
}

interface Orden {
  id: string;
  codigo: string;
  estado: string;
  version: number;
  total: string;
  totalBase: string;
  lineas: Linea[];
  acciones: Record<string, boolean>;
}

interface Disponible {
  id: string;
  lineas: { id: string; pendiente: string }[];
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let carla: UsuarioPrueba;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;
let compras: Cliente;

const habilitarCompras = (empresaId: string) =>
  datos.enEmpresa(
    empresaId,
    `UPDATE empresa SET modulos = modulos || '{compras}'::text[] WHERE id = $1`,
    [empresaId],
  );

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await habilitarCompras(e.empresaId);
  carla = await persona(datos, e.empresaId, 'Carla', ['compras', 'colaborador']);
  [admin, ana, luis, rosa, compras] = await Promise.all(
    [e.admin, e.ana, e.luis, e.rosa, carla].map((u) => conectar(app, u)),
  );
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const centro = (extra: object = {}) => ({
  codigo: 'CC-100',
  nombre: 'Operación',
  areaId: e.areas.operaciones,
  activo: true,
  ...extra,
});

async function crearCentro(extra: object = {}): Promise<string> {
  const respuesta = await admin.post('/centros-costo', centro(extra));
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

const proveedor = (extra: object = {}) => ({
  razonSocial: 'Papelera Central SAC',
  identificador: '20111111111',
  pais: 'PE',
  rubro: 'Útiles de oficina',
  contactoNombre: 'Paula Ríos',
  contactoCorreo: 'ventas@papelera.test',
  contactoTelefono: '+51987654321',
  condicionesPago: 'Crédito a 30 días',
  cuenta: '002-193-001234567890',
  activo: true,
  ...extra,
});

async function crearProveedor(extra: object = {}): Promise<string> {
  const respuesta = await compras.post('/proveedores', proveedor(extra));
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

/** Activa el flujo del tipo del sistema y devuelve su id. */
async function tipoDeCompra(): Promise<string> {
  const lista = await admin.get('/tipos-solicitud');
  const tipo = (
    lista.body.elementos as { id: string; sistema: string | null; version: number }[]
  ).find((t) => t.sistema === 'compra');
  if (!tipo) throw new Error('No existe el tipo de compra');
  const activado = await admin.put(`/tipos-solicitud/${tipo.id}/flujo`, {
    version: tipo.version,
    etapas: [jefeDelArea],
  });
  expect(activado.status).toBe(204);
  return tipo.id;
}

const LINEAS = [
  {
    clase: 'bien',
    descripcion: 'Resma de papel',
    cantidad: '10',
    unidad: 'unidad',
    precio: '10.00',
    tasa: '18',
  },
  {
    clase: 'servicio',
    descripcion: 'Instalación',
    cantidad: '1',
    unidad: 'servicio',
    precio: '200.00',
    tasa: '0',
  },
];

const valoresDeCompra = (centroId: string, lineas: object[] = LINEAS) => ({
  centro_costo: centroId,
  justificacion: 'Reposición del trimestre',
  lineas,
  total: { moneda: 'PEN' },
});

async function pedir(tipoId: string, centroId: string): Promise<string> {
  const creada = await ana.post('/solicitudes', {
    tipoId,
    asunto: 'Papel e instalación',
    valores: valoresDeCompra(centroId),
  });
  expect(creada.status).toBe(201);
  return creada.body.id as string;
}

/** Solicitud de compra aprobada por S/ 318.00, con sus líneas. */
async function aprobada(): Promise<{ id: string; papel: string; instalacion: string }> {
  const centroId = await crearCentro();
  const id = await pedir(await tipoDeCompra(), centroId);
  await enviar(ana, id);
  expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  const lineas = (await detalle(ana, id)).valores.lineas as { id: string }[];
  return { id, papel: lineas[0].id, instalacion: lineas[1].id };
}

async function orden(cliente: Cliente, id: string): Promise<Orden> {
  const respuesta = await cliente.get(`/ordenes-compra/${id}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as Orden;
}

const emitir = async (id: string) =>
  compras.post(`/ordenes-compra/${id}/emision`, { version: (await orden(compras, id)).version });

describe('HU-061 centros de costo', () => {
  it('CA1 y CA2: código único; con movimientos no se elimina, se desactiva', async () => {
    const id = await crearCentro();
    const repetido = await admin.post('/centros-costo', centro({ codigo: 'cc-100' }));
    expect([repetido.status, repetido.body.codigo]).toEqual([409, 'CODIGO_EN_USO']);
    expect((await ana.post('/centros-costo', centro({ codigo: 'CC-200' }))).status).toBe(403);

    await pedir(await tipoDeCompra(), id);
    const solicitud = (await ana.get('/solicitudes')).body.elementos[0].id as string;
    await enviar(ana, solicitud);
    const eliminado = await admin.delete(`/centros-costo/${id}`);
    expect([eliminado.status, eliminado.body.codigo]).toEqual([409, 'CENTRO_CON_MOVIMIENTOS']);
    const baja = await admin.put(`/centros-costo/${id}`, {
      ...centro({ activo: false }),
      version: 1,
    });
    expect(baja.status).toBe(204);

    const libre = await crearCentro({ codigo: 'CC-300' });
    expect((await admin.delete(`/centros-costo/${libre}`)).status).toBe(204);
  });
});

describe('HU-023 proveedores', () => {
  it('CA2 y CA3: identificador único por país y cuenta cifrada y enmascarada', async () => {
    const id = await crearProveedor();
    const repetido = await compras.post('/proveedores', proveedor({ razonSocial: 'Otra SAC' }));
    expect([repetido.status, repetido.body.codigo]).toEqual([409, 'IDENTIFICADOR_EN_USO']);
    await crearProveedor({ pais: 'CL' });

    const visto = await compras.get(`/proveedores/${id}`);
    expect(visto.body.cuenta).toBe('••••7890');
    expect(JSON.stringify(visto.body)).not.toContain('001234567890');
    const [fila] = await datos.enEmpresa<{ cuenta_cifrada: Buffer }>(
      e.empresaId,
      'SELECT cuenta_cifrada FROM proveedor WHERE id = $1',
      [id],
    );
    expect(fila.cuenta_cifrada.toString('latin1')).not.toContain('001234567890');

    // Sin enviar la cuenta se conserva.
    const { cuenta, ...sinCuenta } = proveedor({ rubro: 'Papel' });
    expect(cuenta).toBeDefined();
    const editado = await compras.put(`/proveedores/${id}`, { ...sinCuenta, version: 1 });
    expect(editado.status).toBe(204);
    expect((await compras.get(`/proveedores/${id}`)).body.cuenta).toBe('••••7890');
    const eventos = await datos.eventos(e.empresaId, carla.id);
    expect(JSON.stringify(eventos)).not.toContain('001234567890');
  });

  it('solo lo mantiene quien tiene compras sobre la empresa, y no cruza empresas', async () => {
    const id = await crearProveedor();
    expect((await ana.post('/proveedores', proveedor({ pais: 'CL' }))).status).toBe(403);
    expect((await ana.get('/proveedores?buscar=papelera')).body.total).toBe(1);

    const otra = await escenario(datos);
    await habilitarCompras(otra.empresaId);
    const ajeno = await conectar(
      app,
      await persona(datos, otra.empresaId, 'Cora', ['compras', 'colaborador']),
    );
    expect((await ajeno.get('/proveedores')).body.total).toBe(0);
    expect((await ajeno.get(`/proveedores/${id}`)).status).toBe(404);
  });

  it('repetir el alta con la misma clave no duplica', async () => {
    compras.con('Idempotency-Key', 'alta-1');
    expect(await crearProveedor()).toBe(await crearProveedor());
  });
});

describe('HU-024 solicitud de compra', () => {
  it('CA1 a CA3: tipo del sistema con líneas, total calculado y centro de costo', async () => {
    const centroId = await crearCentro();
    const tipoId = await tipoDeCompra();
    const editarTipo = await admin.put(`/tipos-solicitud/${tipoId}`, {
      version: 2,
      nombre: 'Otro nombre',
      activo: true,
      campos: [{ id: 'x', etiqueta: 'X', tipo: 'texto', obligatorio: false }],
      adjuntos: [],
    });
    expect(editarTipo.body.codigo).toBe('TIPO_DE_SISTEMA');

    const sinLineas = await ana.post('/solicitudes', {
      tipoId,
      asunto: 'Vacía',
      valores: valoresDeCompra(centroId, []),
    });
    const envio = await ana.post(`/solicitudes/${sinLineas.body.id}/enviar`, { version: 1 });
    expect([envio.status, envio.body.campo]).toEqual([422, 'lineas']);

    const id = await pedir(tipoId, centroId);
    await enviar(ana, id);
    const enviada = await detalle(ana, id);
    expect(enviada.valores.total).toMatchObject({ monto: '318.00', moneda: 'PEN' });
    expect(enviada.area?.id).toBe(e.areas.operaciones);
  });

  it('sin el módulo de compras no hay solicitudes de compra', async () => {
    await datos.enEmpresa(
      e.empresaId,
      `UPDATE empresa SET modulos = array_remove(modulos, 'compras') WHERE id = $1`,
      [e.empresaId],
    );
    const lista = (await admin.get('/tipos-solicitud')).body.elementos as {
      sistema: string | null;
    }[];
    expect(lista.some((t) => t.sistema === 'compra')).toBe(false);
  });
});

describe('HU-025 órdenes de compra', () => {
  it('CA1, CA2 y CA7: desde lo aprobado, sin superar la cantidad por línea', async () => {
    const solicitud = await aprobada();
    const proveedorId = await crearProveedor();
    const pedirOrden = (lineas: object[]) =>
      compras.post('/ordenes-compra', { solicitudId: solicitud.id, proveedorId, lineas });

    const primera = await pedirOrden([{ lineaSolicitud: solicitud.papel, cantidad: '6' }]);
    expect(primera.status).toBe(201);
    const creada = await orden(compras, primera.body.id as string);
    expect(creada).toMatchObject({ codigo: 'OC-2026-000001', estado: 'Borrador', total: '70.80' });

    // El borrador ya consume cantidad.
    const demasiado = await pedirOrden([{ lineaSolicitud: solicitud.papel, cantidad: '5' }]);
    expect(demasiado.status).toBe(422);
    expect(demasiado.body.mensaje).toContain('4.00');
    const disponibles = (await compras.get('/ordenes-compra/solicitudes-disponibles'))
      .body as Disponible[];
    expect(disponibles[0].lineas.map((l) => l.pendiente)).toEqual(['4.00', '1.00']);
  });

  it('CA1: solo desde solicitudes de compra aprobadas y con proveedor activo', async () => {
    const centroId = await crearCentro();
    const borrador = await pedir(await tipoDeCompra(), centroId);
    const proveedorId = await crearProveedor();
    const sinAprobar = await compras.post('/ordenes-compra', {
      solicitudId: borrador,
      proveedorId,
      lineas: [],
    });
    expect(sinAprobar.status).toBe(422);

    await enviar(ana, borrador);
    const enRevision = await compras.post('/ordenes-compra', {
      solicitudId: borrador,
      proveedorId,
      lineas: [],
    });
    expect([enRevision.status, enRevision.body.codigo]).toEqual([409, 'SOLICITUD_NO_APROBADA']);

    await decidir(luis, borrador, 'aprobar');
    const inactivo = await crearProveedor({ identificador: '20222222222', activo: false });
    const [papel] = (await detalle(ana, borrador)).valores.lineas as { id: string }[];
    const rechazada = await compras.post('/ordenes-compra', {
      solicitudId: borrador,
      proveedorId: inactivo,
      lineas: [{ lineaSolicitud: papel.id, cantidad: '1' }],
    });
    expect([rechazada.status, rechazada.body.campo]).toEqual([422, 'proveedorId']);
  });

  it('CA3 y CA4: tolerancia al emitir; lo emitido no se edita, se anula', async () => {
    const solicitud = await aprobada();
    const proveedorId = await crearProveedor();
    const nueva = async (lineas: object[]) =>
      (
        await compras.post('/ordenes-compra', {
          solicitudId: solicitud.id,
          proveedorId,
          lineas,
        })
      ).body.id as string;
    const uno = await nueva([{ lineaSolicitud: solicitud.papel, cantidad: '10' }]);
    const dos = await nueva([
      { lineaSolicitud: solicitud.instalacion, cantidad: '1', precio: '210' },
    ]);

    // 118.00 + 210.00 = 328.00 supera los 318.00 aprobados.
    const excedida = await emitir(uno);
    expect([excedida.status, excedida.body.codigo]).toEqual([409, 'SUPERA_LO_APROBADO']);

    const empresa = (await admin.get('/empresa')).body as Record<string, unknown>;
    const parametros = await admin.put('/empresa/parametros', {
      version: empresa.version,
      formatoFecha: empresa.formatoFecha,
      zonaHoraria: empresa.zonaHoraria,
      idioma: empresa.idioma,
      prefijoSolicitud: empresa.prefijoSolicitud,
      prefijoOrden: 'PEDIDO',
      toleranciaOrdenes: '5',
    });
    expect(parametros.status).toBe(204);
    expect((await emitir(uno)).status).toBe(204);

    const emitida = await orden(compras, uno);
    expect(emitida.acciones).toMatchObject({ editar: false, anular: true });
    const editar = await compras.put(`/ordenes-compra/${uno}`, {
      version: emitida.version,
      proveedorId,
      lineas: [{ lineaSolicitud: solicitud.papel, cantidad: '1' }],
    });
    expect([editar.status, editar.body.codigo]).toEqual([409, 'ESTADO_CAMBIADO']);

    const anular = await compras.post(`/ordenes-compra/${uno}/anulacion`, {
      version: emitida.version,
      motivo: 'Precio equivocado',
    });
    expect(anular.status).toBe(204);
    // Anulada, su cantidad vuelve a estar libre y el prefijo nuevo no renumera.
    const tres = await nueva([{ lineaSolicitud: solicitud.papel, cantidad: '10' }]);
    expect((await orden(compras, tres)).codigo).toBe('PEDIDO-2026-000003');
    expect((await orden(compras, dos)).codigo).toBe('OC-2026-000002');
  });

  it('CA6: la recibida en parte se cierra con saldo y libera lo no recibido', async () => {
    const solicitud = await aprobada();
    const proveedorId = await crearProveedor();
    const creada = await compras.post('/ordenes-compra', {
      solicitudId: solicitud.id,
      proveedorId,
      lineas: [{ lineaSolicitud: solicitud.papel, cantidad: '10' }],
    });
    const id = creada.body.id as string;
    await emitir(id);
    const antes = await compras.post(`/ordenes-compra/${id}/cierre`, {
      version: (await orden(compras, id)).version,
      motivo: 'Sin stock',
    });
    expect(antes.body.codigo).toBe('ESTADO_CAMBIADO');

    // Las recepciones llegan en R3: aquí se simulan.
    await datos.enEmpresa(e.empresaId, `UPDATE orden_compra SET estado = 'Recibida parcial'`);
    await datos.enEmpresa(e.empresaId, 'UPDATE linea_orden SET recibida = 3');
    const cierre = await compras.post(`/ordenes-compra/${id}/cierre`, {
      version: (await orden(compras, id)).version,
      motivo: 'El proveedor no tiene el saldo',
    });
    expect(cierre.status).toBe(204);
    expect((await orden(compras, id)).estado).toBe('Cerrada con saldo pendiente');
    const disponibles = (await compras.get('/ordenes-compra/solicitudes-disponibles'))
      .body as Disponible[];
    expect(disponibles[0].lineas[0].pendiente).toBe('7.00');
  });

  it('CA5: PDF y comprobantes, visibles según la solicitud y sin cruzar empresas', async () => {
    const solicitud = await aprobada();
    const proveedorId = await crearProveedor();
    const creada = await compras.post('/ordenes-compra', {
      solicitudId: solicitud.id,
      proveedorId,
      observaciones: 'Entregar en recepción',
      lineas: [{ lineaSolicitud: solicitud.papel, cantidad: '2' }],
    });
    const id = creada.body.id as string;

    const pdf = await compras.bajar(`/ordenes-compra/${id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const comprobante = await compras.adjuntar('post', '/documentos', PDF, 'factura.pdf', {
      nombre: 'Factura F001-1',
      categoria: 'Comprobantes',
      entidadTipo: 'orden',
      entidadId: id,
    });
    expect(comprobante.status).toBe(201);
    await trabajos(app);
    expect((await compras.get(`/documentos?entidadId=${id}`)).body.total).toBe(1);

    // Quien pidió la compra ve su orden pero no la exporta; un tercero no la ve.
    expect((await ana.get(`/ordenes-compra/${id}`)).status).toBe(200);
    expect((await ana.get('/ordenes-compra')).body.total).toBe(1);
    expect((await ana.bajar(`/ordenes-compra/${id}/pdf`)).status).toBe(403);
    expect((await ana.post(`/ordenes-compra/${id}/emision`, { version: 1 })).status).toBe(403);
    expect((await rosa.get(`/ordenes-compra/${id}`)).status).toBe(404);
    expect((await rosa.get('/ordenes-compra')).body.total).toBe(0);

    const otra = await escenario(datos);
    await habilitarCompras(otra.empresaId);
    const ajeno = await conectar(
      app,
      await persona(datos, otra.empresaId, 'Cora', ['compras', 'colaborador']),
    );
    expect((await ajeno.get(`/ordenes-compra/${id}`)).status).toBe(404);
    expect((await ajeno.bajar(`/ordenes-compra/${id}/pdf`)).status).toBe(404);
    expect((await ajeno.get('/ordenes-compra')).body.total).toBe(0);
    expect((await ajeno.get('/ordenes-compra/solicitudes-disponibles')).body).toEqual([]);

    // HU-006 CA3: la orden abierta cuenta para deshabilitar el módulo.
    const abiertos = await app
      .get(TenantDb)
      .enEmpresa(e.empresaId, (trx) => app.get(ProcesosDeEmpresa).abiertos(trx, 'compras'));
    expect(abiertos).toBe(1);
    const acciones = (await datos.eventos(e.empresaId, carla.id)).map((x) => x.accion);
    expect(acciones).toEqual(
      expect.arrayContaining(['proveedor.creacion', 'orden.creacion', 'orden.exportacion']),
    );
  });
});

describe('HU-082 reporte de compras y HU-015 indicadores', () => {
  interface Fila {
    clase: string;
    codigo: string;
    estado: string;
    proveedor: { id: string } | null;
    importeBase: string;
  }

  async function conUnaEmitida(): Promise<string> {
    const solicitud = await aprobada();
    const proveedorId = await crearProveedor();
    const creada = await compras.post('/ordenes-compra', {
      solicitudId: solicitud.id,
      proveedorId,
      lineas: [{ lineaSolicitud: solicitud.papel, cantidad: '5' }],
    });
    expect((await emitir(creada.body.id as string)).status).toBe(204);
    await compras.post('/ordenes-compra', {
      solicitudId: solicitud.id,
      proveedorId,
      lineas: [{ lineaSolicitud: solicitud.papel, cantidad: '1' }],
    });
    return proveedorId;
  }

  const reporte = async (cliente: Cliente, consulta = ''): Promise<Fila[]> => {
    const respuesta = await cliente.get(`/ordenes-compra/reporte${consulta}`);
    expect(respuesta.status).toBe(200);
    return respuesta.body.elementos as Fila[];
  };

  it('CA1 y CA2: solicitudes y órdenes con proveedor, estado y montos, filtradas', async () => {
    const proveedorId = await conUnaEmitida();

    const todo = await reporte(compras);
    expect(todo.map((f) => f.clase).sort()).toEqual(['Orden', 'Orden', 'Solicitud']);
    expect(todo.find((f) => f.clase === 'Solicitud')).toMatchObject({
      estado: 'Aprobada',
      proveedor: null,
      importeBase: '318.00',
    });
    expect(await reporte(compras, '?estado=Emitida')).toMatchObject([
      { clase: 'Orden', proveedor: { id: proveedorId }, importeBase: '59.00' },
    ]);
    expect(await reporte(compras, `?proveedorId=${proveedorId}`)).toHaveLength(2);
    expect(await reporte(compras, `?areaId=${e.areas.finanzas}`)).toHaveLength(0);
    expect(await reporte(compras, `?responsableId=${e.ana.id}`)).toHaveLength(1);
    expect(await reporte(compras, '?desde=2027-01-01')).toHaveLength(0);
    // Quien pidió ve lo suyo; un tercero, nada.
    expect(await reporte(ana)).toHaveLength(3);
    expect(await reporte(rosa)).toHaveLength(0);
  });

  it('CA3: exporta lo filtrado, solo con permiso', async () => {
    await conUnaEmitida();
    const csv = await compras.post('/ordenes-compra/reporte/exportar', {
      formato: 'csv',
      estado: 'Emitida',
    });
    expect(csv.status).toBe(200);
    const lineas = csv.text.trim().split('\r\n');
    expect(lineas).toHaveLength(2);
    expect(lineas[0]).toContain('Proveedor');
    expect(lineas[1]).toContain('Papelera Central SAC');
    const libro = await compras.descargar('/ordenes-compra/reporte/exportar', {
      formato: 'xlsx',
    });
    expect(libro.status).toBe(200);
    expect((libro.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect((await ana.post('/ordenes-compra/reporte/exportar', { formato: 'csv' })).status).toBe(
      403,
    );
  });

  it('HU-015: órdenes por estado y monto emitido', async () => {
    await conUnaEmitida();
    const respuesta = await compras.get('/ordenes-compra/indicadores');
    expect(respuesta.body).toEqual({
      moneda: 'PEN',
      emitido: '59.00',
      porEstado: [
        { estado: 'Borrador', cantidad: 1, total: '11.80' },
        { estado: 'Emitida', cantidad: 1, total: '59.00' },
      ],
    });
    expect((await ana.get('/ordenes-compra/indicadores')).status).toBe(403);
  });
});
