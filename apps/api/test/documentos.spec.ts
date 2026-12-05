// R2, bloque 4: repositorio documental (HU-063).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import {
  borrador,
  conectar,
  crearTipo,
  enviar,
  escenario,
  type Escenario,
  ids,
  INFECTADO,
  jefeDelArea,
  PDF,
  trabajos,
} from './soporte/solicitudes';

interface Documento {
  id: string;
  nombre: string;
  version: number;
  etiquetas: string[];
  versiones: { id: string; numero: number; analisis: string }[];
  acciones: { editar: boolean; eliminar: boolean };
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let rosa: Cliente;
let carlos: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  await datos.asignarRol(e.luis, 'jefe_area');
  [admin, ana, luis, rosa, carlos] = await Promise.all(
    [e.admin, e.ana, e.luis, e.rosa, e.carlos].map((u) => conectar(app, u)),
  );
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const subir = (cliente: Cliente, campos: Record<string, string> = {}, contenido = PDF) =>
  cliente.adjuntar('post', '/documentos', contenido, 'politica.pdf', {
    nombre: 'Política de viajes',
    categoria: 'Políticas',
    entidadTipo: 'empresa',
    ...campos,
  });

async function subido(cliente: Cliente, campos: Record<string, string> = {}): Promise<string> {
  const respuesta = await subir(cliente, campos);
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

async function ver(cliente: Cliente, id: string): Promise<Documento> {
  const respuesta = await cliente.get(`/documentos/${id}`);
  expect(respuesta.status).toBe(200);
  return respuesta.body as Documento;
}

const enlace = (cliente: Cliente, id: string, versionId: string) =>
  cliente.post(`/documentos/${id}/versiones/${versionId}/enlace`);

describe('HU-063 repositorio documental', () => {
  it('CA1 y CA3: se clasifican y se buscan por nombre, categoría y etiqueta', async () => {
    const id = await subido(admin, { etiquetas: 'Viajes, gastos' });
    await subido(admin, { nombre: 'Manual de marca', categoria: 'Manuales' });
    for (const consulta of ['buscar=viajes', 'categoria=pol%C3%ADticas', 'etiqueta=VIAJES']) {
      expect(ids((await admin.get(`/documentos?${consulta}`)).body)).toEqual([id]);
    }
    expect((await ver(admin, id)).etiquetas).toEqual(['viajes', 'gastos']);
  });

  it('CA2: las versiones se suman y solo se descargan las analizadas', async () => {
    const id = await subido(admin);
    const [primera] = (await ver(admin, id)).versiones;
    const antes = await enlace(admin, id, primera.id);
    expect([antes.status, antes.body.codigo]).toEqual([409, 'ARCHIVO_NO_DISPONIBLE']);

    const nueva = await admin.adjuntar('post', `/documentos/${id}/versiones`, PDF, 'v2.pdf');
    expect(nueva.status).toBe(204);
    await trabajos(app);
    expect((await ver(admin, id)).versiones.map((v) => [v.numero, v.analisis])).toEqual([
      [2, 'Limpio'],
      [1, 'Limpio'],
    ]);

    const { url } = (await enlace(admin, id, primera.id)).body as { url: string };
    const ruta = url.replace('/api/v1', '');
    const archivo = await admin.bajar(ruta);
    expect(archivo.status).toBe(200);
    expect(archivo.body).toEqual(PDF);
    // El enlace es de quien lo pidió y dura 5 minutos.
    expect((await carlos.get(ruta)).status).toBe(404);
    reloj.avanzar(5 * 60);
    expect((await admin.get(ruta)).status).toBe(404);
    const acciones = (await datos.eventos(e.empresaId, e.admin.id)).map((x) => x.accion);
    expect(acciones).toEqual(
      expect.arrayContaining(['documento.carga', 'documento.version', 'documento.descarga']),
    );
  });

  it('rechaza tipos no admitidos y retira lo infectado', async () => {
    const ejecutable = await admin.adjuntar('post', '/documentos', PDF, 'x.exe', {
      nombre: 'X',
      categoria: 'Y',
      entidadTipo: 'empresa',
    });
    expect(ejecutable.status).toBe(422);

    const infectado = await subir(admin, {}, INFECTADO);
    await trabajos(app);
    const documento = await ver(admin, infectado.body.id as string);
    expect(documento.versiones[0].analisis).toBe('Infectado');
    expect((await enlace(admin, documento.id, documento.versiones[0].id)).status).toBe(409);
  });

  it('CA3: cada quien ve lo de su alcance; lo sensible exige el permiso especial', async () => {
    const publico = await subido(admin);
    const sensible = await subido(admin, { nombre: 'Planilla', sensible: 'true' });
    // La colaboradora solo ve lo propio; el auditor ve la empresa pero no lo sensible.
    expect((await ana.get(`/documentos/${publico}`)).status).toBe(404);
    expect(ids((await carlos.get('/documentos')).body)).toEqual([publico]);
    expect((await carlos.get(`/documentos/${sensible}`)).status).toBe(404);
    expect((await carlos.delete(`/documentos/${publico}`)).status).toBe(403);
  });

  it('un documento de una solicitud exige verla y hereda su área', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const solicitud = await borrador(ana, tipo);
    const campos = { entidadTipo: 'solicitud', entidadId: solicitud };
    expect((await subir(rosa, campos)).status).toBe(422);
    const id = await subido(ana, campos);

    // Todavía es un borrador: solo su autora la ve.
    expect((await subir(luis, campos)).status).toBe(422);
    await enviar(ana, solicitud);
    expect((await ver(luis, id)).acciones.editar).toBe(false);
    expect((await rosa.get(`/documentos/${id}`)).status).toBe(404);

    // Lo propio ya no se quita cuando el registro deja de ser editable.
    const quitar = await ana.delete(`/documentos/${id}`);
    expect([quitar.status, quitar.body.codigo]).toEqual([409, 'REGISTRO_NO_EDITABLE']);
  });

  it('CA4: la eliminación es lógica y queda auditada', async () => {
    const id = await subido(admin);
    expect((await admin.delete(`/documentos/${id}`)).status).toBe(204);
    expect((await admin.get(`/documentos/${id}`)).status).toBe(404);
    expect((await admin.get('/documentos')).body.total).toBe(0);
    const [fila] = await datos.enEmpresa<{ estado: string }>(
      e.empresaId,
      'SELECT estado FROM documento WHERE id = $1',
      [id],
    );
    expect(fila.estado).toBe('Eliminado');
    const acciones = (await datos.eventos(e.empresaId, e.admin.id)).map((x) => x.accion);
    expect(acciones).toContain('documento.eliminacion');
  });

  it('el documento de una empresa no existe para otra', async () => {
    const id = await subido(admin);
    await trabajos(app);
    const [version] = (await ver(admin, id)).versiones;
    const otra = await escenario(datos);
    const ajeno = await conectar(app, otra.admin);
    expect((await ajeno.get('/documentos')).body.total).toBe(0);
    expect((await ajeno.get(`/documentos/${id}`)).status).toBe(404);
    expect((await ajeno.delete(`/documentos/${id}`)).status).toBe(404);
    expect((await enlace(ajeno, id, version.id)).status).toBe(404);
    const forzado = await subir(ajeno, { entidadTipo: 'area', entidadId: e.areas.operaciones });
    expect(forzado.status).toBe(422);
  });
});
