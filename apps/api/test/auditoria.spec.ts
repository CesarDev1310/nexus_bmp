// HU-046: registro de auditoría.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Client } from 'pg';
import { AuditoriaService } from '../src/modules/auditoria';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos } from './soporte/datos';
import { clientePg } from './soporte/pg';
import { RecursoPruebaModule } from './soporte/recurso-prueba';

let app: NestExpressApplication;
let datos: Datos;
let comoApp: Client;
let empresa: string;

beforeAll(async () => {
  app = await crearApp(new RelojFalso(), [RecursoPruebaModule]);
  datos = await Datos.abrir();
  comoApp = await clientePg('nexus_app');
  empresa = await datos.empresa();
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  await comoApp.end();
  await datos.cerrar();
  await app.close();
});

const sesionesDe = (usuarioId: string) =>
  datos.sinEmpresa('SELECT id FROM identidad.sesion WHERE usuario_id = $1', [usuarioId]);

describe('Contenido de los eventos', () => {
  it('TC-011: audita el inicio fallido con todos sus campos y sin la contraseña', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);

    const respuesta = await cliente.login(usuario.correo, 'Clave-Errada-000');

    const eventos = await datos.eventos(empresa, usuario.id);
    expect(eventos).toEqual([
      expect.objectContaining({
        empresa_id: empresa,
        usuario_id: usuario.id,
        accion: 'sesion.inicio',
        entidad: 'sesion',
        resultado: 'fallo',
        correlacion_id: respuesta.body.correlacionId,
        fecha: new Date('2026-12-03T15:00:00.000Z'),
        ip: cliente.ip,
      }),
    ]);
    expect(JSON.stringify(eventos)).not.toContain('Clave-Errada-000');
  });

  it('audita inicio y cierre de sesión sin tokens', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);
    await cliente.login(usuario.correo);
    const tokens = Object.values(cliente.cookies);

    await cliente.post('/auth/logout');

    const eventos = await datos.eventos(empresa, usuario.id);
    expect(eventos.map((e) => [e.accion, e.resultado]).sort()).toEqual([
      ['sesion.cierre', 'exito'],
      ['sesion.inicio', 'exito'],
    ]);
    const texto = JSON.stringify(eventos);
    for (const secreto of [...tokens, CLAVE]) expect(texto).not.toContain(secreto);
  });

  it('CA8: un correo inexistente va al registro de plataforma, sin guardar el correo', async () => {
    const respuesta = await new Cliente(app).login('nadie@andina.test');

    const filas = await datos.sinEmpresa(
      'SELECT * FROM auditoria_plataforma WHERE correlacion_id = $1',
      [respuesta.body.correlacionId],
    );
    expect(filas).toEqual([
      expect.objectContaining({ accion: 'sesion.inicio', resultado: 'fallo', usuario_id: null }),
    ]);
    expect(JSON.stringify(filas)).not.toContain('nadie@');
  });
});

describe('TC-013: la auditoría es de solo inserción', () => {
  it.each([
    'UPDATE auditoria_evento SET accion = accion',
    'DELETE FROM auditoria_evento',
    'TRUNCATE auditoria_evento',
    'UPDATE auditoria_plataforma SET accion = accion',
    'DELETE FROM auditoria_plataforma',
  ])('el rol de la aplicación no puede ejecutar %s', async (consulta) => {
    await expect(comoApp.query(consulta)).rejects.toThrow(/permission denied/);
  });

  it('ni siquiera el rol dueño puede modificarla sin quitar el disparador', async () => {
    await expect(datos.enEmpresa(empresa, 'DELETE FROM auditoria_evento')).rejects.toThrow(
      /solo inserción/,
    );
  });

  it('la API no ofrece borrar eventos', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);
    await cliente.login(usuario.correo);

    const respuesta = await cliente.delete('/auditoria/00000000-0000-4000-8000-000000000000');

    expect(respuesta.status).toBe(404);
  });
});

describe('TC-014: sin auditoría no hay operación (CA5)', () => {
  const fallar = () =>
    jest
      .spyOn(app.get(AuditoriaService), 'registrar')
      .mockRejectedValue(new Error('auditoría caída'));

  it('revierte la aprobación', async () => {
    const usuario = await datos.usuario(empresa);
    const recurso = await datos.recurso(empresa, 'pendiente');
    const cliente = new Cliente(app);
    await cliente.login(usuario.correo);
    fallar();

    const respuesta = await cliente.post(`/recursos-prueba/${recurso}/aprobar`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.mensaje).not.toContain('auditoría caída');
    const [fila] = await datos.enEmpresa(
      empresa,
      'SELECT estado FROM recurso_prueba WHERE id = $1',
      [recurso],
    );
    expect(fila.estado).toBe('Pendiente');
  });

  it('no crea la sesión si no puede auditar el inicio', async () => {
    const usuario = await datos.usuario(empresa);
    fallar();
    const cliente = new Cliente(app);

    const respuesta = await cliente.login(usuario.correo);

    expect(respuesta.status).toBe(500);
    expect(cliente.cookies).toEqual({});
    expect(await sesionesDe(usuario.id)).toHaveLength(0);
  });
});
