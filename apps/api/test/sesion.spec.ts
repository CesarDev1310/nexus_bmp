// HU-001: inicio y cierre de sesión.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { cabecerasCookie, Cliente, crearApp, RelojFalso, sinActividad } from './soporte/app';
import { CLAVE, Datos, type UsuarioPrueba } from './soporte/datos';

let app: NestExpressApplication;
let reloj: RelojFalso;
let datos: Datos;
let empresa: string;

beforeAll(async () => {
  reloj = new RelojFalso();
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  empresa = await datos.empresa();
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function conSesion(): Promise<{ cliente: Cliente; usuario: UsuarioPrueba }> {
  const usuario = await datos.usuario(empresa);
  const cliente = new Cliente(app);
  expect((await cliente.login(usuario.correo)).status).toBe(200);
  return { cliente, usuario };
}

async function fallar(cliente: Cliente, correo: string, veces: number): Promise<void> {
  for (let i = 0; i < veces; i += 1) {
    expect((await cliente.login(correo, 'Mala-000000000')).status).toBe(401);
  }
}

describe('Autenticación', () => {
  it('TC-015: inicia sesión y devuelve el contexto de la empresa', async () => {
    const usuario = await datos.usuario(empresa);

    const respuesta = await new Cliente(app).login(`  ${usuario.correo.toUpperCase()}  `);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      usuario: { id: usuario.id, nombres: 'Ana', apellidos: 'Pérez', correo: usuario.correo },
      empresa: { id: empresa, nombreComercial: 'Empresa de prueba' },
      expiraEnSegundos: 1800,
      limitadaPorDuracionMaxima: false,
      esPlataforma: false,
      mfaPendiente: false,
    });
  });

  it('TC-016: responde igual ante clave errónea y correo inexistente', async () => {
    const usuario = await datos.usuario(empresa);

    const errada = await new Cliente(app).login(usuario.correo, 'Mala-000000000');
    const inexistente = await new Cliente(app).login('nadie@andina.test', 'Mala-000000000');

    expect([errada.status, inexistente.status]).toEqual([401, 401]);
    const sinId = ({ codigo, mensaje, campo }: Record<string, unknown>) => ({
      codigo,
      mensaje,
      campo,
    });
    expect(sinId(errada.body)).toEqual(sinId(inexistente.body));
  });

  it.each([
    ['usuario inactivo', 'Activa', 'Inactivo', 'CUENTA_INACTIVA'],
    ['cuenta bloqueada a mano', 'Activa', 'Bloqueado', 'CUENTA_BLOQUEADA'],
    ['empresa suspendida', 'Suspendida', 'Activo', 'EMPRESA_NO_ACTIVA'],
    ['empresa desactivada', 'Desactivada', 'Activo', 'EMPRESA_NO_ACTIVA'],
  ] as const)(
    'TC-017: %s no entra; el motivo solo se ve con la clave correcta',
    async (_, estadoEmpresa, estadoCuenta, codigo) => {
      const usuario = await datos.usuario(await datos.empresa(estadoEmpresa), estadoCuenta);
      const cliente = new Cliente(app);

      const errada = await cliente.login(usuario.correo, 'Mala-000000000');
      const correcta = await cliente.login(usuario.correo);

      expect(errada.body.codigo).toBe('CREDENCIALES_INVALIDAS');
      expect(correcta.status).toBe(401);
      expect(correcta.body.codigo).toBe(codigo);
      expect(cliente.cookies).toEqual({});
    },
  );

  it('valida los datos de entrada con 422 y señala el campo', async () => {
    const cliente = new Cliente(app);

    const sinCorreo = await cliente.post('/auth/login', { correo: '   ', password: CLAVE });
    const sobrante = await cliente.post('/auth/login', {
      correo: 'a@andina.test',
      password: CLAVE,
      recordar: true,
    });

    expect([sinCorreo.status, sinCorreo.body.campo]).toEqual([422, 'correo']);
    expect([sobrante.status, sobrante.body.campo]).toEqual([422, 'recordar']);
  });
});

describe('Bloqueo y límites', () => {
  it('TC-018: con 4 fallos entra; con 5 queda bloqueada', async () => {
    const primero = await datos.usuario(empresa);
    const segundo = await datos.usuario(empresa);

    const a = new Cliente(app);
    await fallar(a, primero.correo, 4);
    expect((await a.login(primero.correo)).status).toBe(200);

    const b = new Cliente(app);
    await fallar(b, segundo.correo, 5);
    const bloqueada = await b.login(segundo.correo);
    expect(bloqueada.status).toBe(401);
    expect(bloqueada.body.codigo).toBe('CREDENCIALES_INVALIDAS');
    expect(await datos.eventos(empresa, segundo.id)).toContainEqual(
      expect.objectContaining({ accion: 'cuenta.bloqueo' }),
    );
  });

  it('TC-018: un inicio correcto reinicia el contador', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);
    await fallar(cliente, usuario.correo, 4);
    await cliente.login(usuario.correo);
    reloj.avanzar(61);

    await fallar(cliente, usuario.correo, 4);

    expect((await cliente.login(usuario.correo)).status).toBe(200);
  });

  it('cuenta los fallos simultáneos', async () => {
    const usuario = await datos.usuario(empresa);
    await Promise.all(
      Array.from({ length: 5 }, () => new Cliente(app).login(usuario.correo, 'Mala-000000000')),
    );

    expect((await new Cliente(app).login(usuario.correo)).status).toBe(401);
  });

  it('TC-019: sigue bloqueada a 14:59 y entra a 15:00', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);
    await fallar(cliente, usuario.correo, 5);

    reloj.avanzar(14 * 60 + 59);
    expect((await cliente.login(usuario.correo)).status).toBe(401);
    reloj.avanzar(1);
    expect((await cliente.login(usuario.correo)).status).toBe(200);
  });

  it('TC-020: el intento 11 por cuenta e IP en un minuto devuelve 429', async () => {
    const usuario = await datos.usuario(empresa);
    const cliente = new Cliente(app);

    const estados: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      estados.push((await cliente.login(usuario.correo, 'Mala-000000000')).status);
    }

    expect(estados).toEqual([...Array<number>(10).fill(401), 429]);
    expect((await new Cliente(app).login('otra@andina.test')).status).toBe(401);
  });

  it('limita a 100 peticiones de autenticación por minuto y por IP', async () => {
    const cliente = new Cliente(app);
    for (let i = 0; i < 100; i += 1) {
      expect((await cliente.post('/auth/refresh')).status).toBe(401);
    }
    expect((await cliente.post('/auth/refresh')).status).toBe(429);
    reloj.avanzar(60);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it('limita a 100 peticiones por minuto y por usuario autenticado', async () => {
    const { cliente } = await conSesion();
    for (let i = 0; i < 100; i += 1) {
      expect((await cliente.get('/auth/sesion')).status).toBe(200);
    }
    expect((await cliente.get('/auth/sesion')).status).toBe(429);
  });
});

describe('Cierre y protección de tokens', () => {
  it('TC-021: al cerrar sesión los tokens anteriores dejan de servir', async () => {
    const { cliente } = await conSesion();
    const anteriores = { ...cliente.cookies };

    expect((await cliente.post('/auth/logout')).status).toBe(204);
    expect(cliente.cookies).toEqual({});

    cliente.cookies = anteriores;
    expect((await cliente.get('/auth/sesion')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it.each([9, 10])('TC-022: reutilizar un token rotado a los %i s se acepta', async (segundos) => {
    const { cliente } = await conSesion();
    const original = { ...cliente.cookies };
    await cliente.post('/auth/refresh');

    reloj.avanzar(segundos);
    cliente.cookies = { ...original };

    expect((await cliente.post('/auth/refresh')).status).toBe(204);
    expect((await cliente.get('/auth/sesion')).status).toBe(200);
  });

  it('TC-022: reutilizarlo a los 11 s revoca la sesión completa', async () => {
    const { cliente, usuario } = await conSesion();
    const original = { ...cliente.cookies };
    await cliente.post('/auth/refresh');
    const vigentes = { ...cliente.cookies };

    reloj.avanzar(11);
    cliente.cookies = { ...original };
    expect((await cliente.post('/auth/refresh')).status).toBe(401);

    cliente.cookies = vigentes;
    expect((await cliente.get('/auth/sesion')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
    expect(await datos.eventos(empresa, usuario.id)).toContainEqual(
      expect.objectContaining({ accion: 'sesion.reutilizacion_token', resultado: 'denegado' }),
    );
  });

  it('dos renovaciones simultáneas del mismo token se aceptan', async () => {
    const { cliente } = await conSesion();
    const gemelo = new Cliente(app);
    gemelo.cookies = { ...cliente.cookies };

    const [a, b] = await Promise.all([cliente.post('/auth/refresh'), gemelo.post('/auth/refresh')]);

    expect([a.status, b.status]).toEqual([204, 204]);
  });

  it('TC-023: las cookies son HttpOnly, Secure y SameSite', async () => {
    const usuario = await datos.usuario(empresa);

    const respuesta = await new Cliente(app).login(usuario.correo);

    const cookies = cabecerasCookie(respuesta.headers);
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/; HttpOnly/);
      expect(cookie).toMatch(/; Secure/);
      expect(cookie).toMatch(/; SameSite=Strict/);
    }
  });

  it('exige la cabecera contra CSRF y un origen conocido', async () => {
    const usuario = await datos.usuario(empresa);
    const { default: request } = await import('supertest');
    const login = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ correo: usuario.correo, password: CLAVE });

    expect((await login()).status).toBe(403);
    expect(
      (await login().set('x-nexus-csrf', '1').set('Origin', 'https://atacante.test')).status,
    ).toBe(403);
    expect(
      (await login().set('x-nexus-csrf', '1').set('Origin', 'http://localhost:4200')).status,
    ).toBe(200);
  });
});

describe('Inactividad y duración', () => {
  it('TC-024: quedan 301 s a 24:59 y 300 s a 25:00; continuar extiende la sesión', async () => {
    const { cliente } = await conSesion();

    await sinActividad(cliente, reloj, 24 * 60 + 59);
    expect((await cliente.get('/auth/sesion')).body.expiraEnSegundos).toBe(301);
    reloj.avanzar(1);
    expect((await cliente.get('/auth/sesion')).body.expiraEnSegundos).toBe(300);

    const continuada = await cliente.post('/auth/continuar');
    expect(continuada.body.expiraEnSegundos).toBe(1800);
  });

  it('TC-025: una acción a 29:59 se acepta', async () => {
    const { cliente } = await conSesion();
    await sinActividad(cliente, reloj, 29 * 60 + 59);

    expect((await cliente.post('/auth/continuar')).status).toBe(200);
  });

  it('TC-025: a 30:00 toda petición devuelve 401, también la renovación', async () => {
    const { cliente } = await conSesion();
    await sinActividad(cliente, reloj, 30 * 60);

    expect((await cliente.post('/auth/continuar')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it('CA9: consultar notificaciones y renovar no mantiene viva la sesión', async () => {
    const { cliente } = await conSesion();

    for (let minuto = 1; minuto < 30; minuto += 1) {
      reloj.avanzar(60);
      if (minuto % 10 === 0) expect((await cliente.post('/auth/refresh')).status).toBe(204);
      expect((await cliente.get('/notificaciones/no-leidas')).status).toBe(200);
    }
    reloj.avanzar(2 * 60);

    expect((await cliente.get('/notificaciones/no-leidas')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it('termina a las 12 h aunque haya actividad', async () => {
    const { cliente } = await conSesion();
    const continuar = async () => {
      expect((await cliente.post('/auth/refresh')).status).toBe(204);
      return cliente.post('/auth/continuar');
    };

    for (let i = 1; i < 72; i += 1) {
      reloj.avanzar(10 * 60);
      expect((await continuar()).status).toBe(200);
    }
    reloj.avanzar(9 * 60 + 59);
    const ultima = await continuar();
    expect(ultima.body).toMatchObject({ expiraEnSegundos: 1, limitadaPorDuracionMaxima: true });

    reloj.avanzar(1);
    expect((await cliente.post('/auth/continuar')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it('suspender la empresa corta las sesiones abiertas', async () => {
    const otra = await datos.empresa();
    const usuario = await datos.usuario(otra);
    const cliente = new Cliente(app);
    await cliente.login(usuario.correo);

    await datos.enEmpresa(otra, `UPDATE empresa SET estado = 'Suspendida' WHERE id = $1`, [otra]);

    expect((await cliente.get('/auth/sesion')).status).toBe(401);
    expect((await cliente.post('/auth/refresh')).status).toBe(401);
  });

  it('sin sesión responde 401', async () => {
    const cliente = new Cliente(app);
    expect((await cliente.get('/auth/sesion')).status).toBe(401);
    expect((await cliente.get('/notificaciones/no-leidas')).status).toBe(401);
  });
});
