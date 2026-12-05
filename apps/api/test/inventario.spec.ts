// HU-028 (almacenes y productos), HU-029 (movimientos y existencias) y HU-030 (activos).
import './entorno-pruebas';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import { correosDe } from './soporte/identidad';
import { conectar, escenario, type Escenario } from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
/** Responsable de almacén. */
let pedro: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET modulos = modulos || '{inventario}'::text[]`,
  );
  await datos.asignarRol(e.pedro, 'almacen');
  await datos.asignarRol(e.luis, 'jefe_area');
  [admin, pedro] = await Promise.all([e.admin, e.pedro].map((u) => conectar(app, u)));
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function creado(cliente: Cliente, ruta: string, cuerpo: object): Promise<string> {
  const respuesta = await cliente.post(ruta, cuerpo);
  expect([respuesta.status, respuesta.body]).toEqual([201, expect.anything()]);
  return respuesta.body.id as string;
}

const almacen = (codigo = `A-${randomUUID().slice(0, 6)}`) => ({
  codigo,
  nombre: `Almacén ${codigo}`,
  ubicaciones: ['Estante 1'],
  activo: true,
});

const producto = (extra: Record<string, unknown> = {}) => ({
  sku: `P-${randomUUID().slice(0, 8)}`,
  nombre: 'Papel A4',
  categoria: 'Útiles',
  unidad: 'paquete',
  decimales: 0,
  activo: true,
  ...extra,
});

const crearAlmacen = () => creado(pedro, '/inventario/almacenes', almacen());
const crearProducto = (extra: Record<string, unknown> = {}) =>
  creado(pedro, '/inventario/productos', producto(extra));

const mover = (
  tipo: string,
  productoId: string,
  almacenId: string,
  cantidad: string,
  extra: Record<string, unknown> = {},
) =>
  pedro.post('/inventario/movimientos', {
    tipo,
    productoId,
    almacenId,
    cantidad,
    motivo: 'Prueba',
    ...extra,
  });

interface Existencia {
  almacenId: string;
  cantidad: string;
  bajoMinimo: boolean;
}

async function saldo(productoId: string, almacenId: string): Promise<string> {
  const { body } = await pedro.get(
    `/inventario/existencias?productoId=${productoId}&almacenId=${almacenId}`,
  );
  return (body.elementos as Existencia[])[0]?.cantidad ?? '0';
}

const kardex = async (productoId: string) =>
  (await pedro.get(`/inventario/movimientos?productoId=${productoId}&tamano=100`)).body
    .elementos as {
    id: string;
    operacionId: string;
    almacenId: string;
    tipo: string;
    cantidad: string;
    saldo: string;
    motivo: string;
    responsable: string;
    reversible: boolean;
  }[];

const avisosDeStock = async (cliente: Cliente) =>
  (
    (await cliente.get('/notificaciones')).body.elementos as { tipo: string; titulo: string }[]
  ).filter((n) => n.tipo === 'stock_minimo');

describe('HU-028 Almacenes y productos', () => {
  it('CA1 y CA2: códigos y SKU únicos por empresa, sin distinguir mayúsculas', async () => {
    await creado(pedro, '/inventario/almacenes', almacen('CEN'));
    const repetido = await pedro.post('/inventario/almacenes', almacen('cen'));
    expect([repetido.status, repetido.body.campo]).toEqual([409, 'codigo']);

    const nuevo = producto({ sku: 'ABC-1', decimales: 2 });
    const id = await creado(pedro, '/inventario/productos', nuevo);
    const otro = await pedro.post('/inventario/productos', producto({ sku: 'abc-1' }));
    expect([otro.status, otro.body.campo]).toEqual([409, 'sku']);
    expect((await pedro.get(`/inventario/productos/${id}`)).body).toMatchObject({
      sku: 'ABC-1',
      unidad: 'paquete',
      decimales: 2,
      existencias: [],
    });
    expect((await pedro.post('/inventario/productos', producto({ decimales: 4 }))).status).toBe(
      422,
    );

    // La misma clave en otra empresa no choca.
    const ajena = await escenario(datos);
    await datos.enEmpresa(
      ajena.empresaId,
      `UPDATE empresa SET modulos = modulos || '{inventario}'::text[]`,
    );
    await datos.asignarRol(ajena.pedro, 'almacen');
    const otraEmpresa = await conectar(app, ajena.pedro);
    await creado(otraEmpresa, '/inventario/productos', producto({ sku: 'ABC-1' }));
    expect((await otraEmpresa.get(`/inventario/productos/${id}`)).status).toBe(404);
    expect((await otraEmpresa.get('/inventario/almacenes')).body).toEqual([]);
  });

  it('CA3: exige 0 ≤ mínimo ≤ máximo con los decimales del producto', async () => {
    const [almacenId, productoId] = [await crearAlmacen(), await crearProducto()];
    const limites = (minimo: string | null, maximo: string | null) =>
      pedro.put(`/inventario/productos/${productoId}/limites/${almacenId}`, { minimo, maximo });

    expect((await limites('5', '4')).body.campo).toBe('maximo');
    expect((await limites('-1', '4')).body.campo).toBe('minimo');
    expect((await limites('1.5', '4')).body.campo).toBe('minimo');
    expect((await limites('1', null)).body.campo).toBe('maximo');
    expect((await limites('5', '5')).status).toBe(204);
    expect((await limites(null, null)).status).toBe(204);
  });

  it('solo registra quien puede; los demás consultan según la sección 3', async () => {
    const productoId = await crearProducto();
    expect((await admin.get(`/inventario/productos/${productoId}`)).status).toBe(200);
    expect((await admin.post('/inventario/productos', producto())).status).toBe(403);
    const ana = await conectar(app, e.ana);
    expect((await ana.get('/inventario/productos')).status).toBe(403);
  });
});

describe('HU-029 Movimientos, existencias y alertas', () => {
  let central: string;
  let norte: string;
  let productoId: string;

  beforeEach(async () => {
    central = await crearAlmacen();
    norte = await crearAlmacen();
    productoId = await crearProducto();
  });

  it('CA1: registra entradas, salidas y ajustes con cantidad, motivo y responsable', async () => {
    expect((await mover('entrada', productoId, central, '10')).status).toBe(201);
    expect((await mover('salida', productoId, central, '3')).status).toBe(201);
    expect((await mover('ajuste', productoId, central, '2')).body.campo).toBe('sentido');
    expect((await mover('ajuste', productoId, central, '2', { sentido: 'disminuye' })).status).toBe(
      201,
    );
    for (const cantidad of ['0', '-1', '1.5', 'diez']) {
      const rechazo = await mover('entrada', productoId, central, cantidad);
      expect([rechazo.status, rechazo.body.campo]).toEqual([422, 'cantidad']);
    }
    expect((await mover('entrada', productoId, central, '1', { motivo: ' ' })).body.campo).toBe(
      'motivo',
    );
    expect(await saldo(productoId, central)).toBe('5');
    const asientos = await kardex(productoId);
    expect(asientos.map((a) => [a.tipo, a.cantidad, a.saldo])).toEqual([
      ['ajuste', '-2', '5'],
      ['salida', '-3', '7'],
      ['entrada', '10', '10'],
    ]);
    expect(asientos[0].responsable).toBe('Pedro Pérez');
  });

  it('CA2: salidas simultáneas nunca dejan el saldo negativo', async () => {
    await mover('entrada', productoId, central, '5');
    const salidas = await Promise.all(
      Array.from({ length: 4 }, () => mover('salida', productoId, central, '2')),
    );
    expect(salidas.map((r) => r.status).sort()).toEqual([201, 201, 409, 409]);
    expect(salidas.find((r) => r.status === 409)!.body.codigo).toBe('STOCK_INSUFICIENTE');
    expect(await saldo(productoId, central)).toBe('1');
    expect(await kardex(productoId)).toHaveLength(3);
  });

  it('CA3: la transferencia es atómica y exige almacenes distintos', async () => {
    await mover('entrada', productoId, central, '4');
    const mismo = await mover('transferencia', productoId, central, '1', { destinoId: central });
    expect(mismo.body.campo).toBe('destinoId');
    const demasiado = await mover('transferencia', productoId, central, '9', { destinoId: norte });
    expect(demasiado.status).toBe(409);
    expect([await saldo(productoId, central), await saldo(productoId, norte)]).toEqual(['4', '0']);

    const bien = await mover('transferencia', productoId, central, '3', { destinoId: norte });
    expect(bien.status).toBe(201);
    expect([await saldo(productoId, central), await saldo(productoId, norte)]).toEqual(['1', '3']);
    const [a, b] = await kardex(productoId);
    expect(a.operacionId).toBe(b.operacionId);
  });

  it('CA4: no se edita; se revierte una sola vez con el movimiento inverso', async () => {
    await mover('entrada', productoId, central, '4');
    await mover('transferencia', productoId, central, '4', { destinoId: norte });
    const [transferencia] = await kardex(productoId);
    const revertir = (id: string) =>
      pedro.post(`/inventario/movimientos/${id}/revertir`, { motivo: 'Error de digitación' });

    const dobles = await Promise.all([revertir(transferencia.id), revertir(transferencia.id)]);
    expect(dobles.map((r) => r.status).sort()).toEqual([201, 409]);
    expect([await saldo(productoId, central), await saldo(productoId, norte)]).toEqual(['4', '0']);

    const asientos = await kardex(productoId);
    expect(asientos).toHaveLength(5);
    expect(asientos.map((a) => a.reversible)).toEqual([false, false, false, false, true]);
    expect((await revertir(asientos[0].id)).status).toBe(409);
    expect((await revertir(randomUUID())).status).toBe(404);
    expect((await pedro.put(`/inventario/movimientos/${asientos[4].id}`, {})).status).toBe(404);
  });

  it('CA2: repetir la petición con la misma clave no duplica', async () => {
    pedro.con('Idempotency-Key', randomUUID());
    const primera = await mover('entrada', productoId, central, '2');
    const segunda = await mover('entrada', productoId, central, '2');
    expect(segunda.body.operacionId).toBe(primera.body.operacionId);
    expect(await saldo(productoId, central)).toBe('2');
  });

  it('CA5 y CA6: avisa al cruzar el mínimo, no repite y vuelve a avisar tras recuperarse', async () => {
    await mover('entrada', productoId, central, '10');
    await pedro.put(`/inventario/productos/${productoId}/limites/${central}`, {
      minimo: '3',
      maximo: '20',
    });
    expect(await avisosDeStock(pedro)).toHaveLength(0);

    await mover('salida', productoId, central, '7');
    await mover('salida', productoId, central, '1');
    expect(await avisosDeStock(pedro)).toHaveLength(1);
    const bajos = (await admin.get('/inventario/existencias?bajoMinimo=true')).body;
    expect([bajos.total, bajos.elementos[0].cantidad]).toEqual([1, '2']);

    reloj.avanzar(1);
    await mover('entrada', productoId, central, '8');
    expect((await admin.get('/inventario/existencias?bajoMinimo=true')).body.total).toBe(0);
    reloj.avanzar(1);
    await mover('salida', productoId, central, '8');
    expect(await avisosDeStock(pedro)).toHaveLength(2);
    expect(await avisosDeStock(admin)).toHaveLength(0);

    // RN-009: el correo no lleva cantidades.
    const correos = (await correosDe(app, e.pedro.correo)).filter((c) =>
      c.asunto.includes('Stock mínimo'),
    );
    expect(correos).toHaveLength(2);
    expect(correos[0].texto).not.toMatch(/\b[28]\b/);
    expect(correos[0].texto).toContain('/inventario');
  });

  it('un almacén o producto con existencias no se desactiva', async () => {
    await mover('entrada', productoId, central, '1');
    const [actual] = ((await pedro.get('/inventario/almacenes')).body as { id: string }[]).filter(
      (a) => a.id === central,
    ) as unknown as ReturnType<typeof almacen>[];
    const apagar = await pedro.put(`/inventario/almacenes/${central}`, {
      codigo: actual.codigo,
      nombre: actual.nombre,
      ubicaciones: actual.ubicaciones,
      activo: false,
      version: 1,
    });
    expect(apagar.body.codigo).toBe('CON_EXISTENCIAS');
    expect((await mover('salida', productoId, central, '1')).status).toBe(201);
  });
});

describe('HU-030 Activos y mantenimientos', () => {
  const activo = () => ({
    codigo: `AC-${randomUUID().slice(0, 8)}`,
    descripcion: 'Laptop',
    serie: 'SN-1',
    ubicacion: 'Oficina 2',
  });

  const ver = async (cliente: Cliente, id: string) =>
    (await cliente.get(`/activos/${id}`)).body as {
      estado: string;
      version: number;
      responsable: { id: string } | null;
      acciones: string[];
      historial: { accion: string }[];
      mantenimientos: { tipo: string; costo: string }[];
    };

  const cambiar = async (id: string, accion: string, extra: object = {}) =>
    pedro.post(`/activos/${id}/${accion}`, { version: (await ver(pedro, id)).version, ...extra });

  it('CA1 y CA2: un responsable a la vez, estados de 4.2 y nada que asignar tras la baja', async () => {
    const datosActivo = activo();
    const id = await creado(pedro, '/activos', datosActivo);
    expect((await pedro.post('/activos', datosActivo)).body.campo).toBe('codigo');

    expect((await cambiar(id, 'asignar')).body.campo).toBe('responsableId');
    expect((await cambiar(id, 'asignar', { responsableId: e.ana.id })).status).toBe(204);
    const segundo = await cambiar(id, 'asignar', { responsableId: e.rosa.id });
    expect([segundo.status, segundo.body.codigo]).toEqual([409, 'TRANSICION_INVALIDA']);
    expect((await cambiar(id, 'baja', { comentario: 'x' })).status).toBe(409);

    // Mantenimiento y vuelta: conserva a su responsable.
    expect((await cambiar(id, 'mantenimiento')).status).toBe(204);
    expect((await ver(pedro, id)).estado).toBe('En mantenimiento');
    expect((await cambiar(id, 'finalizar')).status).toBe(204);
    expect(await ver(pedro, id)).toMatchObject({
      estado: 'Asignado',
      responsable: { id: e.ana.id },
      acciones: ['devolver', 'mantenimiento'],
    });

    expect((await cambiar(id, 'devolver')).status).toBe(204);
    expect((await cambiar(id, 'baja')).body.campo).toBe('comentario');
    expect((await cambiar(id, 'baja', { comentario: 'Obsoleto' })).status).toBe(204);
    expect((await cambiar(id, 'asignar', { responsableId: e.ana.id })).status).toBe(409);
    expect((await cambiar(id, 'otra')).status).toBe(404);
    expect((await ver(pedro, id)).historial.map((h) => h.accion)).toEqual([
      'baja',
      'devolver',
      'finalizar',
      'mantenimiento',
      'asignar',
      'alta',
    ]);
  });

  it('CA2: dos asignaciones simultáneas dejan un solo responsable', async () => {
    const id = await creado(pedro, '/activos', activo());
    const respuestas = await Promise.all(
      [e.ana.id, e.rosa.id].map((responsableId) =>
        pedro.post(`/activos/${id}/asignar`, { version: 1, responsableId }),
      ),
    );
    expect(respuestas.map((r) => r.status).sort()).toEqual([204, 409]);
  });

  it('CA3: los mantenimientos se agregan con fecha, detalle y costo, y no se alteran', async () => {
    const id = await creado(pedro, '/activos', activo());
    const registrar = (extra: object = {}) =>
      pedro.post(`/activos/${id}/mantenimientos`, {
        tipo: 'preventivo',
        fecha: '2026-01-10',
        detalle: 'Limpieza',
        costo: '80.50',
        ...extra,
      });
    expect((await registrar()).status).toBe(201);
    expect((await registrar({ tipo: 'correctivo', costo: '0' })).status).toBe(201);
    expect((await registrar({ costo: '-1' })).body.campo).toBe('costo');
    expect((await registrar({ fecha: '2099-01-01' })).body.campo).toBe('fecha');
    expect((await registrar({ tipo: 'otro' })).status).toBe(422);
    expect((await ver(pedro, id)).mantenimientos.map((m) => m.costo).sort()).toEqual([
      '0.00',
      '80.50',
    ]);
    // La base tampoco deja modificarlos desde la aplicación.
    const [{ puede }] = await datos.sinEmpresa<{ puede: boolean }>(
      `SELECT has_table_privilege('nexus_app', 'mantenimiento', 'UPDATE')
           OR has_table_privilege('nexus_app', 'mantenimiento', 'DELETE')
           OR has_table_privilege('nexus_app', 'movimiento', 'UPDATE')
           OR has_table_privilege('nexus_app', 'movimiento', 'DELETE') AS puede`,
    );
    expect(puede).toBe(false);
  });

  it('el jefe de área ve los activos de su gente y la baja de un usuario los señala', async () => {
    const deAna = await creado(pedro, '/activos', activo());
    const deRosa = await creado(pedro, '/activos', activo());
    await cambiar(deAna, 'asignar', { responsableId: e.ana.id });
    await cambiar(deRosa, 'asignar', { responsableId: e.rosa.id });

    const luis = await conectar(app, e.luis);
    expect(
      ((await luis.get('/activos')).body.elementos as { id: string }[]).map((a) => a.id),
    ).toEqual([deAna]);
    expect((await luis.get(`/activos/${deRosa}`)).status).toBe(404);
    expect((await luis.post('/activos', activo())).status).toBe(403);

    const pendientes = (await admin.get(`/usuarios/${e.ana.id}/pendientes`)).body;
    expect(JSON.stringify(pendientes)).toContain('Activo AC-');
  });
});

describe('HU-085 Reporte de inventario y activos', () => {
  const filasCsv = async (cliente: Cliente, seccion: string, filtro: object = {}) => {
    const respuesta = await cliente.post(`/inventario/reporte/${seccion}/exportar`, {
      formato: 'csv',
      ...filtro,
    });
    expect(respuesta.status).toBe(200);
    return respuesta.text.trim().split('\r\n').slice(1);
  };

  const activoAsignado = async (codigo: string, responsableId: string) => {
    const id = await creado(pedro, '/activos', {
      codigo,
      descripcion: 'Portátil',
      ubicacion: 'Piso 2',
    });
    const { version } = (await pedro.get(`/activos/${id}`)).body as { version: number };
    const asignado = await pedro.post(`/activos/${id}/asignar`, { version, responsableId });
    expect(asignado.status).toBe(204);
  };

  it('CA2 y CA3: exporta lo filtrado por almacén, periodo, responsable y estado', async () => {
    const [central, sur] = [await crearAlmacen(), await crearAlmacen()];
    const id = await crearProducto({ nombre: '=Papel' });
    await mover('entrada', id, central, '5');
    await mover('entrada', id, sur, '2');
    await pedro.put(`/inventario/productos/${id}/limites/${sur}`, {
      minimo: '3',
      maximo: '10',
    });

    expect(await filasCsv(pedro, 'existencias')).toHaveLength(2);
    const bajos = await filasCsv(pedro, 'existencias', { bajoMinimo: true });
    expect(bajos).toHaveLength(1);
    // Sección 2.2: la fórmula se neutraliza.
    expect(bajos[0]).toContain("'=Papel");
    expect(bajos[0]).toContain('Sí');

    expect(await filasCsv(pedro, 'movimientos', { almacenId: central })).toHaveLength(1);
    expect(await filasCsv(pedro, 'movimientos', { responsableId: e.pedro.id })).toHaveLength(2);
    expect(await filasCsv(pedro, 'movimientos', { responsableId: e.admin.id })).toHaveLength(0);
    expect(await filasCsv(pedro, 'movimientos', { desde: '2099-01-01' })).toHaveLength(0);
    const enPantalla = await pedro.get(`/inventario/movimientos?responsableId=${e.pedro.id}`);
    expect(enPantalla.body.total).toBe(2);

    const eventos = await datos.eventos(e.empresaId, e.pedro.id);
    expect(JSON.stringify(eventos)).toContain('inventario.exportacion');
  });

  it('CA1 y CA2: activos con ubicación y responsable, por área y estado', async () => {
    await activoAsignado('AC-ANA', e.ana.id);
    await activoAsignado('AC-ROSA', e.rosa.id);
    await creado(pedro, '/activos', { codigo: 'AC-LIBRE', descripcion: 'Monitor' });

    expect(await filasCsv(pedro, 'activos')).toHaveLength(3);
    expect(await filasCsv(pedro, 'activos', { estado: 'Disponible' })).toHaveLength(1);
    const deAna = await filasCsv(pedro, 'activos', { responsableId: e.ana.id });
    expect(deAna).toHaveLength(1);
    expect(deAna[0]).toContain('AC-ANA');
    expect(deAna[0]).toContain('Piso 2');

    const [{ area_id: areaId }] = await datos.enEmpresa<{ area_id: string }>(
      e.empresaId,
      'SELECT area_id FROM usuario WHERE id = $1',
      [e.ana.id],
    );
    const delArea = (await pedro.get(`/activos?areaId=${areaId}`)).body.elementos as {
      codigo: string;
    }[];
    expect(delArea.map((a) => a.codigo)).toContain('AC-ANA');
    expect(await filasCsv(pedro, 'activos', { areaId })).toHaveLength(delArea.length);
    expect(await filasCsv(pedro, 'activos', { hasta: '2000-01-01' })).toHaveLength(0);

    const opciones = (await pedro.get('/inventario/reporte/filtros')).body;
    expect((opciones.responsables as { id: string }[]).map((p) => p.id).sort()).toEqual(
      [e.ana.id, e.rosa.id].sort(),
    );
  });

  it('CA3: el alcance de área también limita la exportación, y exportar pide permiso', async () => {
    await activoAsignado('AC-ANA', e.ana.id);
    await activoAsignado('AC-ROSA', e.rosa.id);
    const luis = await conectar(app, e.luis);
    const filas = await filasCsv(luis, 'activos');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toContain('AC-ANA');

    const ana = await conectar(app, e.ana);
    const negada = await ana.post('/inventario/reporte/activos/exportar', { formato: 'csv' });
    expect(negada.status).toBe(403);
  });
});
