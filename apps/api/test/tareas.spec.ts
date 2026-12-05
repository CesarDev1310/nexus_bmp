// R2, bloque 5: tareas (HU-036) y su reporte (HU-084).
import './entorno-pruebas';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ProcesosDeEmpresa } from '../src/modules/empresas';
import { ProcesosDeOrganizacion } from '../src/modules/organizacion';
import { TenantDb } from '../src/shared/base-de-datos';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
import {
  borrador,
  conectar,
  crearTipo,
  escenario,
  type Escenario,
  persona,
  ubicar,
} from './soporte/solicitudes';

interface Tarea {
  id: string;
  titulo: string;
  estado: string;
  version: number;
  vencida: boolean;
  cumplimiento: string;
  responsable: { id: string } | null;
  area: { id: string } | null;
  entidad: { tipo: string; id: string } | null;
  acciones: Record<string, boolean>;
  comentarios: { texto: string; autor: { id: string } }[];
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let jefa: UsuarioPrueba;
let colega: UsuarioPrueba;
let admin: Cliente;
let ana: Cliente;
let sara: Cliente;
let rosa: Cliente;
let julia: Cliente;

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
  // Julia dirige Operaciones como Jefa de área; Sara es compañera de Ana.
  jefa = await persona(datos, e.empresaId, 'Julia', ['jefe_area', 'colaborador']);
  colega = await persona(datos, e.empresaId, 'Sara');
  await ubicar(datos, jefa, e.areas.operaciones);
  await ubicar(datos, colega, e.areas.operaciones);
  [admin, ana, sara, rosa, julia] = await Promise.all(
    [e.admin, e.ana, colega, e.rosa, jefa].map((u) => conectar(app, u)),
  );
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const nueva = (extra: object = {}) => ({
  titulo: 'Ordenar el archivo',
  descripcion: 'Carpetas de noviembre',
  prioridad: 'Media',
  fechaLimite: '2026-12-10',
  ...extra,
});

async function crear(cliente: Cliente, extra: object): Promise<string> {
  const respuesta = await cliente.post('/tareas', nueva(extra));
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body.id as string;
}

async function tarea(cliente: Cliente, id: string): Promise<Tarea> {
  const respuesta = await cliente.get(`/tareas/${id}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as Tarea;
}

async function accion(cliente: Cliente, id: string, nombre: string) {
  const { version } = await tarea(cliente, id);
  return cliente.post(`/tareas/${id}/${nombre}`, { version });
}

describe('HU-036 tareas', () => {
  it('CA1 y CA2: a una persona o a un área, dentro del alcance de quien la crea', async () => {
    const ambos = { responsableId: e.ana.id, areaId: e.areas.operaciones };
    expect((await julia.post('/tareas', nueva(ambos))).status).toBe(422);
    expect((await julia.post('/tareas', nueva())).status).toBe(422);
    // La jefa de Operaciones no asigna a Finanzas; el colaborador no crea.
    expect((await julia.post('/tareas', nueva({ responsableId: e.rosa.id }))).status).toBe(422);
    expect((await julia.post('/tareas', nueva({ areaId: e.areas.finanzas }))).status).toBe(422);
    expect((await ana.post('/tareas', nueva({ responsableId: e.ana.id }))).status).toBe(403);
    // Un auditor no puede recibir tareas.
    expect((await admin.post('/tareas', nueva({ responsableId: e.carlos.id }))).status).toBe(422);

    const opciones = (await julia.get('/tareas/opciones')).body as {
      responsables: { id: string }[];
      areas: { id: string }[];
    };
    expect(opciones.responsables.map((r) => r.id)).toContain(e.ana.id);
    expect(opciones.responsables.map((r) => r.id)).not.toContain(e.rosa.id);
    expect(opciones.areas.map((a) => a.id)).not.toContain(e.areas.finanzas);
  });

  it('CA2: quien integra el área toma la tarea y pasa a ser responsable', async () => {
    const id = await crear(julia, { areaId: e.areas.operaciones });
    expect((await tarea(ana, id)).acciones).toMatchObject({ tomar: true, iniciar: false });
    expect((await rosa.get(`/tareas/${id}`)).status).toBe(404);

    expect((await accion(ana, id, 'tomar')).status).toBe(204);
    expect(await tarea(ana, id)).toMatchObject({
      responsable: { id: e.ana.id },
      area: { id: e.areas.operaciones },
    });
    // Una vez tomada, el resto del área deja de verla.
    expect((await sara.get(`/tareas/${id}`)).status).toBe(404);
  });

  it('CA3 y CA4: transiciones, cancelación y comentarios', async () => {
    const id = await crear(julia, { responsableId: e.ana.id });
    expect((await accion(ana, id, 'completar')).body.codigo).toBe('ESTADO_NO_PERMITE');
    // La responsable no cancela lo que no creó.
    expect((await accion(ana, id, 'cancelar')).status).toBe(403);
    expect((await accion(ana, id, 'iniciar')).status).toBe(204);
    expect((await accion(ana, id, 'completar')).status).toBe(204);
    expect(await tarea(ana, id)).toMatchObject({
      estado: 'Completada',
      cumplimiento: 'A tiempo',
    });
    expect((await accion(julia, id, 'cancelar')).status).toBe(409);
    expect((await accion(ana, id, 'reabrir')).status).toBe(204);
    expect((await accion(julia, id, 'cancelar')).status).toBe(204);
    expect((await tarea(ana, id)).estado).toBe('Cancelada');

    expect((await ana.post(`/tareas/${id}/comentarios`, { texto: 'Listo' })).status).toBe(204);
    expect((await ana.post(`/tareas/${id}/comentarios`, { texto: ' ' })).status).toBe(422);
    expect((await ana.post(`/tareas/${id}/comentarios`, { texto: 'a'.repeat(2001) })).status).toBe(
      422,
    );
    expect((await tarea(julia, id)).comentarios).toMatchObject([
      { texto: 'Listo', autor: { id: e.ana.id } },
    ]);
  });

  it('CA5: vistas de pendientes, vencidas y completadas según la fecha de la empresa', async () => {
    const atrasada = await crear(julia, { responsableId: e.ana.id, fechaLimite: '2026-12-01' });
    const alDia = await crear(julia, { responsableId: e.ana.id });
    const vista = async (nombre: string) =>
      ((await ana.get(`/tareas?vista=${nombre}`)).body.elementos as Tarea[]).map((t) => t.id);

    expect(await vista('pendientes')).toEqual([atrasada, alDia]);
    expect(await vista('vencidas')).toEqual([atrasada]);
    expect((await tarea(ana, atrasada)).vencida).toBe(true);
    await accion(ana, atrasada, 'iniciar');
    await accion(ana, atrasada, 'completar');
    expect(await vista('completadas')).toEqual([atrasada]);
    expect(await vista('vencidas')).toEqual([]);
    expect((await tarea(ana, atrasada)).cumplimiento).toBe('Con retraso');
  });

  it('la edición exige alcance y versión, y repetir el alta no duplica', async () => {
    julia.con('Idempotency-Key', randomUUID());
    const cuerpo = nueva({ responsableId: e.ana.id });
    const primera = await julia.post('/tareas', cuerpo);
    const segunda = await julia.post('/tareas', cuerpo);
    expect(segunda.body.id).toBe(primera.body.id);
    const id = primera.body.id as string;

    const cambios = { ...cuerpo, titulo: 'Ordenar y rotular' };
    expect((await ana.put(`/tareas/${id}`, { ...cambios, version: 1 })).status).toBe(403);
    expect((await julia.put(`/tareas/${id}`, { ...cambios, version: 1 })).status).toBe(204);
    expect((await julia.put(`/tareas/${id}`, { ...cambios, version: 1 })).status).toBe(409);
    expect((await tarea(ana, id)).titulo).toBe('Ordenar y rotular');
    const eventos = (await datos.eventos(e.empresaId, jefa.id)).map((x) => x.accion);
    expect(eventos).toEqual(expect.arrayContaining(['tarea.creacion', 'tarea.modificacion']));
  });

  it('CA6: asociar exige ver el registro y no da acceso a él', async () => {
    const tipoId = await crearTipo(admin);
    const solicitudDeRosa = await borrador(rosa, tipoId);
    const solicitud = await borrador(admin, tipoId);

    const ajena = await julia.post(
      '/tareas',
      nueva({ responsableId: e.ana.id, entidadTipo: 'solicitud', entidadId: solicitudDeRosa }),
    );
    expect([ajena.status, ajena.body.campo]).toEqual([422, 'entidadId']);

    const id = await crear(admin, {
      responsableId: e.ana.id,
      entidadTipo: 'solicitud',
      entidadId: solicitud,
    });
    expect((await tarea(ana, id)).entidad).toEqual({ tipo: 'solicitud', id: solicitud });
    expect((await ana.get(`/solicitudes/${solicitud}`)).status).toBe(404);
  });

  it('procesos abiertos, pendientes de la persona, reporte y aislamiento', async () => {
    const id = await crear(julia, { responsableId: e.ana.id });
    await crear(julia, { areaId: e.areas.operaciones, titulo: 'Inventario' });
    const enEmpresa = <T>(operacion: Parameters<TenantDb['enEmpresa']>[1]) =>
      app.get(TenantDb).enEmpresa(e.empresaId, operacion) as Promise<T>;
    expect(await enEmpresa((trx) => app.get(ProcesosDeEmpresa).abiertos(trx, 'tareas'))).toBe(2);
    expect(
      await enEmpresa<string[]>((trx) =>
        app.get(ProcesosDeOrganizacion, { strict: false }).pendientesDe(trx, e.ana.id),
      ),
    ).toContain('Tarea "Ordenar el archivo"');

    const csv = await julia.post('/tareas/exportar', {
      formato: 'csv',
      responsableId: e.ana.id,
    });
    expect(csv.status).toBe(200);
    const lineas = csv.text.trim().split('\r\n');
    expect(lineas).toHaveLength(2);
    expect(lineas[0]).toContain('Cumplimiento');
    expect(lineas[1]).toContain('En plazo');
    expect((await ana.post('/tareas/exportar', { formato: 'csv' })).status).toBe(403);

    const otra = await escenario(datos);
    await datos.enEmpresa(
      otra.empresaId,
      `UPDATE empresa SET modulos = modulos || '{tareas}'::text[] WHERE id = $1`,
      [otra.empresaId],
    );
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/tareas')).body.total).toBe(0);
    expect((await ajeno.get(`/tareas/${id}`)).status).toBe(404);
  });
});
