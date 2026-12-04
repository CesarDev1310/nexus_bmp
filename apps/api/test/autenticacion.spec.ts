import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SuperadminService } from '../src/modules/identidad';
import { desdeBase32 } from '../src/modules/identidad/domain/totp';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos, type UsuarioPrueba } from './soporte/datos';
import { correosDe, ingresarConMfa, tokenDe, totp } from './soporte/identidad';
import { clientePg } from './soporte/pg';
import { RecursoPruebaModule } from './soporte/recurso-prueba';

const reloj = new RelojFalso();
const NUEVA = 'Nueva-Clave-2026!';
let app: NestExpressApplication;
let datos: Datos;
let empresa: string;

beforeAll(async () => {
  app = await crearApp(reloj, [RecursoPruebaModule]);
  datos = await Datos.abrir();
  empresa = await datos.empresa();
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const usuario = () => datos.usuario(empresa);

async function conSesion(persona: UsuarioPrueba, password = CLAVE): Promise<Cliente> {
  const cliente = new Cliente(app);
  const { status } = await cliente.login(persona.correo, password);
  expect(status).toBe(200);
  return cliente;
}

async function pedirEnlace(persona: UsuarioPrueba): Promise<string> {
  const { status } = await new Cliente(app).post('/auth/recuperar', { correo: persona.correo });
  expect(status).toBe(200);
  return tokenDe(app, persona.correo, 'restablecer');
}

const restablecer = (token: string, password = NUEVA) =>
  new Cliente(app).post('/auth/restablecer', { token, password });

describe('HU-052 Recuperación y cambio de contraseña', () => {
  it('TC-040 el enlace vale a los 29:59 y no a los 30:01', async () => {
    const [a, b] = [await usuario(), await usuario()];
    const primero = await pedirEnlace(a);
    reloj.avanzar(29 * 60 + 59);
    expect((await restablecer(primero)).status).toBe(204);

    const segundo = await pedirEnlace(b);
    reloj.avanzar(30 * 60 + 1);
    const tarde = await restablecer(segundo);
    expect(tarde.status).toBe(422);
    expect(tarde.body.codigo).toBe('ENLACE_INVALIDO');
  });

  it('TC-041 un enlace nuevo invalida el anterior y solo sirve una vez', async () => {
    const persona = await usuario();
    const e1 = await pedirEnlace(persona);
    reloj.avanzar(61);
    const e2 = await pedirEnlace(persona);

    expect(e2).not.toBe(e1);
    expect((await restablecer(e1)).status).toBe(422);
    expect((await restablecer(e2)).status).toBe(204);
    expect((await restablecer(e2)).status).toBe(422);
    expect((await new Cliente(app).login(persona.correo, NUEVA)).status).toBe(200);
  });

  it('TC-042 no revela si el correo existe', async () => {
    const persona = await usuario();
    const nadie = `nadie.${randomUUID()}@andina.test`;
    const existe = await new Cliente(app).post('/auth/recuperar', { correo: persona.correo });
    const noExiste = await new Cliente(app).post('/auth/recuperar', { correo: nadie });

    expect([existe.status, existe.body]).toEqual([200, {}]);
    expect([noExiste.status, noExiste.body]).toEqual([200, {}]);
    expect(await correosDe(app, nadie)).toHaveLength(0);
  });

  it('TC-043 y TC-044 rechaza longitudes, comprometidas y la clave actual errónea', async () => {
    const persona = await usuario();
    const cliente = await conSesion(persona);
    const cambiar = (nueva: string, actual = CLAVE) =>
      cliente.post('/auth/contrasena', { actual, nueva });

    for (const nueva of ['a1'.repeat(5) + 'b', 'z9'.repeat(64) + 'c', 'password123456']) {
      const { status, body } = await cambiar(nueva);
      expect([status, body.campo]).toEqual([422, 'nueva']);
    }
    const erronea = await cambiar(NUEVA, 'no-es-la-actual');
    expect([erronea.status, erronea.body.campo]).toEqual([422, 'actual']);
    expect((await new Cliente(app).login(persona.correo)).status).toBe(200);

    const doce = 'Ab3-Cd4-Ef5!';
    expect((await cambiar(doce)).status).toBe(204);
    expect((await cambiar('q7'.repeat(64), doce)).status).toBe(204);
  });

  it('TC-045 el cambio cierra las demás sesiones y avisa por correo', async () => {
    const persona = await usuario();
    const [pc, movil] = [await conSesion(persona), await conSesion(persona)];

    const cambio = await pc.post('/auth/contrasena', { actual: CLAVE, nueva: NUEVA });

    expect(cambio.status).toBe(204);
    expect((await movil.get('/auth/sesion')).status).toBe(401);
    expect((await pc.get('/auth/sesion')).status).toBe(200);
    const avisos = await correosDe(app, persona.correo);
    expect(avisos.map((m) => m.asunto)).toContain('NEXUS: su contraseña cambió');
  });

  it('el bloqueo avisa al titular y restablecer lo levanta (HU-001 CA3, D-08)', async () => {
    const persona = await usuario();
    const cliente = new Cliente(app);
    for (let intento = 0; intento < 5; intento += 1) {
      await cliente.login(persona.correo, 'incorrecta');
    }
    expect((await cliente.login(persona.correo)).status).toBe(401);
    const avisos = await correosDe(app, persona.correo);
    expect(avisos.filter((m) => m.asunto.includes('bloqueada'))).toHaveLength(1);

    expect((await restablecer(await pedirEnlace(persona))).status).toBe(204);
    expect((await new Cliente(app).login(persona.correo, NUEVA)).status).toBe(200);
  });
});

describe('HU-053 Segundo factor', () => {
  it('TC-046 exige configurarlo y la API responde 403 hasta completarlo', async () => {
    const persona = await usuario();
    await datos.exigirMfa(persona.id);
    const cliente = new Cliente(app);

    const ingreso = await cliente.login(persona.correo);
    expect(ingreso.body.mfaPendiente).toBe(true);
    const antes = await cliente.get('/recursos-prueba');
    expect([antes.status, antes.body.codigo]).toEqual([403, 'MFA_PENDIENTE']);

    const preparado = await cliente.post('/auth/mfa/configuracion');
    expect(preparado.body.qr).toMatch(/^data:image\/png;base64,/);
    const secreto = desdeBase32(preparado.body.secreto);
    expect((await cliente.post('/auth/mfa/activar', { codigo: '000000' })).status).toBe(422);
    const activado = await cliente.post('/auth/mfa/activar', { codigo: totp(secreto, reloj) });
    expect(activado.body.codigos).toHaveLength(10);

    expect((await cliente.get('/recursos-prueba')).status).toBe(200);
    expect((await cliente.post('/auth/mfa/configuracion')).status).toBe(409);

    // TC-049: los códigos de recuperación se guardan con hash.
    const guardados = await datos.sinEmpresa<{ hash: Buffer }>(
      'SELECT hash FROM identidad.codigo_recuperacion WHERE usuario_id = $1',
      [persona.id],
    );
    expect(guardados).toHaveLength(10);
    for (const { hash } of guardados) expect(hash).toHaveLength(32);
  });

  it('TC-048 un código TOTP no se acepta dos veces', async () => {
    const persona = await usuario();
    const secreto = await datos.conMfa(persona.id);
    const cliente = new Cliente(app);
    reloj.avanzar(30);
    const codigo = totp(secreto, reloj);

    const primero = await cliente.login(persona.correo);
    expect(primero.body).toEqual({ mfaRequerido: true, desafio: expect.any(String) });
    expect(cliente.cookies).toEqual({});
    const entrada = await cliente.post('/auth/mfa', { desafio: primero.body.desafio, codigo });
    expect(entrada.status).toBe(200);
    await cliente.post('/auth/logout');

    const segundo = await cliente.login(persona.correo);
    const repetido = await cliente.post('/auth/mfa', { desafio: segundo.body.desafio, codigo });
    expect([repetido.status, repetido.body.codigo]).toEqual([401, 'CODIGO_INVALIDO']);
  });

  it('TC-049 un código de recuperación sirve una vez y 5 fallos bloquean', async () => {
    const persona = await usuario();
    const cliente = await conSesion(persona);
    const preparado = await cliente.post('/auth/mfa/configuracion');
    const secreto = desdeBase32(preparado.body.secreto);
    const { body } = await cliente.post('/auth/mfa/activar', { codigo: totp(secreto, reloj) });
    const [recuperacion] = body.codigos as string[];

    const desafio = async () =>
      (await new Cliente(app).login(persona.correo)).body.desafio as string;
    const usar = async (codigo: string) =>
      new Cliente(app).post('/auth/mfa', { desafio: await desafio(), codigo });

    expect((await usar(recuperacion)).status).toBe(200);
    expect((await usar(recuperacion)).body.codigo).toBe('CODIGO_INVALIDO');
    for (let intento = 0; intento < 4; intento += 1) await usar('000000');

    // El quinto fallo bloqueó: ni la contraseña correcta entra.
    const bloqueado = await new Cliente(app).login(persona.correo);
    expect([bloqueado.status, bloqueado.body.codigo]).toEqual([401, 'CREDENCIALES_INVALIDAS']);
  });
});

describe('HU-086 Superadministrador', () => {
  const correo1 = 'super1@nexus.test';
  const correo2 = 'super2@nexus.test';
  const origen = () => ({ correlacionId: randomUUID(), ip: null });
  const datos1 = { correo: correo1, nombres: 'Súper', apellidos: 'Uno' };
  let servicio: SuperadminService;
  const secretos = new Map<string, Buffer>();

  beforeAll(async () => {
    await datos.sinSuperadmins();
    servicio = app.get(SuperadminService);
  });

  const ingresar = async (correo: string, password = NUEVA) => {
    const cliente = new Cliente(app);
    await ingresarConMfa(cliente, correo, secretos.get(correo) as Buffer, reloj, password);
    return cliente;
  };

  /** Activa la cuenta con su enlace y configura el segundo factor obligatorio. */
  async function activar(correo: string): Promise<void> {
    const token = await tokenDe(app, correo, 'activar');
    const cliente = new Cliente(app);
    expect((await cliente.post('/auth/activar', { token, password: NUEVA })).status).toBe(204);
    const ingreso = await cliente.login(correo, NUEVA);
    expect(ingreso.body).toMatchObject({ esPlataforma: true, mfaPendiente: true, empresa: null });
    expect((await cliente.get('/plataforma/superadministradores')).status).toBe(403);
    const preparado = await cliente.post('/auth/mfa/configuracion');
    const secreto = desdeBase32(preparado.body.secreto);
    secretos.set(correo, secreto);
    await cliente.post('/auth/mfa/activar', { codigo: totp(secreto, reloj) });
  }

  const idDe = async (correo: string) =>
    (await servicio.listar()).find((s) => s.correo === correo)?.id as string;

  it('TC-052 con dos instalaciones a la vez se crea una sola cuenta', async () => {
    const otra = await clientePg('nexus_app');
    await otra.query('BEGIN');
    await otra.query(`SELECT * FROM identidad.instalar_superadmin($1, 'A', 'B')`, [correo1]);

    expect(await servicio.instalar(datos1, origen())).toEqual({ resultado: 'en_curso' });

    await otra.query('ROLLBACK');
    await otra.end();
    const resultados = await Promise.all([
      servicio.instalar(datos1, origen()),
      servicio.instalar(datos1, origen()),
    ]);
    expect(resultados.filter((r) => r.resultado === 'creada')).toHaveLength(1);
    expect(await servicio.listar()).toHaveLength(1);
  });

  it('TC-053 reemite la activación pendiente y luego no hace nada', async () => {
    const guardada = await datos.sinEmpresa(
      'SELECT password_hash FROM identidad.cuenta WHERE correo = $1',
      [correo1],
    );
    expect(guardada).toEqual([{ password_hash: null }]);

    const viejo = await tokenDe(app, correo1, 'activar');
    const reemision = await servicio.instalar(datos1, origen());
    expect(reemision.resultado).toBe('reemitida');
    const rechazado = await new Cliente(app).post('/auth/activar', {
      token: viejo,
      password: NUEVA,
    });
    expect(rechazado.status).toBe(422);

    await activar(correo1);
    expect(await servicio.instalar(datos1, origen())).toEqual({ resultado: 'existente' });
  });

  it('TC-054 el primero crea el segundo desde la plataforma', async () => {
    const primero = await ingresar(correo1);
    const creado = await primero.post('/plataforma/superadministradores', {
      correo: correo2,
      nombres: 'Súper',
      apellidos: 'Dos',
    });
    expect(creado.status).toBe(201);
    await activar(correo2);
    expect(await servicio.activos()).toBe(2);

    // El Superadministrador no accede a datos operativos (sección 3).
    expect((await primero.get('/recursos-prueba')).status).toBe(403);
  });

  it('TC-055 no permite bajar de dos cuentas activas', async () => {
    const primero = await ingresar(correo1);
    const accion = async (correo: string, nombre: string) =>
      primero.post(`/plataforma/superadministradores/${await idDe(correo)}/${nombre}`, {
        motivo: 'Rotación',
      });

    const conDos = await accion(correo2, 'desactivar');
    expect([conDos.status, conDos.body.codigo]).toEqual([409, 'MINIMO_SUPERADMINISTRADORES']);
    expect((await accion(correo2, 'bloquear')).status).toBe(409);

    // El bloqueo temporal no cambia el estado ni el conteo (CA8).
    const intruso = new Cliente(app);
    for (let n = 0; n < 5; n += 1) await intruso.login(correo2, 'incorrecta');
    expect(await servicio.activos()).toBe(2);
    reloj.avanzar(15 * 60);

    const tercero = 'super3@nexus.test';
    const sesion = await ingresar(correo1);
    await sesion.post('/plataforma/superadministradores', {
      correo: tercero,
      nombres: 'Súper',
      apellidos: 'Tres',
    });
    await activar(tercero);
    const conTres = await sesion.post(
      `/plataforma/superadministradores/${await idDe(tercero)}/desactivar`,
      { motivo: 'Rotación' },
    );
    expect(conTres.status).toBe(204);
    expect(await servicio.activos()).toBe(2);
  });

  it('TC-056 otro Superadministrador restablece el segundo factor con motivo', async () => {
    const primero = await ingresar(correo1);
    const afectado = await ingresar(correo2);
    const ruta = `/plataforma/superadministradores/${await idDe(correo2)}/restablecer-mfa`;

    expect((await primero.post(ruta, {})).status).toBe(422);
    expect((await primero.post(ruta, { motivo: 'Dispositivo extraviado' })).status).toBe(204);

    expect((await afectado.get('/auth/sesion')).status).toBe(401);
    const entrada = await new Cliente(app).login(correo2, NUEVA);
    expect(entrada.body.mfaPendiente).toBe(true);
    const registrado = await datos.sinEmpresa(
      `SELECT c.detalle FROM auditoria_plataforma e
       JOIN auditoria_contexto_plataforma c ON c.id = e.contexto_id
       WHERE e.accion = 'mfa.restablecimiento'`,
    );
    expect(registrado).toContainEqual({ detalle: { motivo: 'Dispositivo extraviado' } });
  });

  it('TC-057 recupera el acceso con los dos responsables', async () => {
    const base = { correo: correo1, motivo: 'Pérdida de todas las cuentas' };
    await expect(
      servicio.recuperar({ ...base, operaciones: 'Ana', seguridad: 'ana ' }, origen()),
    ).rejects.toThrow(/distintas/);

    const enlace = await servicio.recuperar(
      { ...base, operaciones: 'Responsable de operaciones', seguridad: 'Responsable de seguridad' },
      origen(),
    );
    const token = enlace.split('#token=')[1];
    const recuperada = 'Recuperada-Clave-2026!';
    expect((await restablecer(token, recuperada)).status).toBe(204);
    const entrada = await new Cliente(app).login(correo1, recuperada);
    expect(entrada.body.mfaPendiente).toBe(true);

    const registros = await datos.sinEmpresa(
      'SELECT operaciones, seguridad FROM identidad.recuperacion_plataforma',
    );
    expect(registros).toEqual([
      { operaciones: 'Responsable de operaciones', seguridad: 'Responsable de seguridad' },
    ]);
  });
});
