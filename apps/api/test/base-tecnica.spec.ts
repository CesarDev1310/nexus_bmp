// HU-077: contrato, errores y límites entre módulos.
import './entorno-pruebas';
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Cliente, crearApp, RelojFalso } from './soporte/app';

let app: NestExpressApplication;

beforeAll(async () => {
  app = await crearApp(new RelojFalso());
});

afterAll(() => app.close());

describe('API', () => {
  it('TC-003: un recurso inexistente responde con el formato único de error', async () => {
    const respuesta = await new Cliente(app).get('/noexiste');

    expect(respuesta.status).toBe(404);
    expect(respuesta.body).toEqual({
      codigo: 'NO_ENCONTRADO',
      mensaje: 'No se encontró el recurso.',
      campo: null,
      correlacionId: respuesta.headers['x-correlation-id'],
    });
  });

  it('un cuerpo mal formado usa el mismo formato', async () => {
    const respuesta = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"correo":');

    expect(respuesta.status).toBe(400);
    expect(Object.keys(respuesta.body).sort()).toEqual([
      'campo',
      'codigo',
      'correlacionId',
      'mensaje',
    ]);
  });

  it('publica el contrato OpenAPI bajo /api/v1', async () => {
    const respuesta = await request(app.getHttpServer()).get('/api/v1/openapi.json');

    expect(respuesta.status).toBe(200);
    expect(Object.keys(respuesta.body.paths)).toEqual(
      expect.arrayContaining(['/api/v1/auth/login', '/api/v1/auth/sesion']),
    );
  });
});

describe('TC-002: límites entre módulos', () => {
  const raiz = resolve(__dirname, '..');
  const intruso = resolve(raiz, 'src/modules/notificaciones/intruso-temporal.ts');
  const cruzar = () =>
    spawnSync('npm run boundaries', { cwd: raiz, encoding: 'utf8', shell: true });

  afterAll(() => rmSync(intruso, { force: true }));

  it('el código actual respeta los límites', () => {
    expect(cruzar().status).toBe(0);
  });

  it('falla si un módulo importa el interior de otro', () => {
    writeFileSync(
      intruso,
      "export { RepositorioIdentidadKysely } from '../identidad/infrastructure/repositorio-identidad.kysely';\n",
    );

    const resultado = cruzar();

    expect(resultado.status).not.toBe(0);
    expect(resultado.stdout).toContain('modulo-solo-por-su-api-publica');
  });
});
