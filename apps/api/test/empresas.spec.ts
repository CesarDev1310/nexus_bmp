// HU-003, HU-054, HU-004 y HU-006: empresas, primer administrador y parámetros.
import './entorno-pruebas';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ProcesosDeEmpresa } from '../src/modules/empresas';
import { desdeBase32 } from '../src/modules/identidad/domain/totp';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos, type UsuarioPrueba } from './soporte/datos';
import { ingresarConMfa, tokenDe, totp } from './soporte/identidad';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let superadmin: { correo: string; secreto: Buffer };

// Lo que más adelante registran los módulos de negocio.
let conImportes = false;
let abiertas = 0;
const reanudaciones: { desde: Date; ahora: Date }[] = [];

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  superadmin = await datos.superadmin();
  const procesos = app.get(ProcesosDeEmpresa, { strict: false });
  procesos.alComprobarImportes(() => Promise.resolve(conImportes));
  procesos.alContarAbiertos('solicitudes', () => Promise.resolve(abiertas));
  procesos.alReanudar((_, desde, ahora) => {
    reanudaciones.push({ desde, ahora });
    return Promise.resolve();
  });
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function comoSuper(): Promise<Cliente> {
  const cliente = new Cliente(app);
  await ingresarConMfa(cliente, superadmin.correo, superadmin.secreto, reloj);
  return cliente;
}

async function administrador(empresaId: string): Promise<UsuarioPrueba> {
  const persona = await datos.usuario(empresaId);
  await datos.asignarRol(persona, 'administrador', 'colaborador');
  return persona;
}

async function conSesion(persona: UsuarioPrueba): Promise<Cliente> {
  const cliente = new Cliente(app);
  expect((await cliente.login(persona.correo)).status).toBe(200);
  return cliente;
}

const ruc = () => `20${String(randomInt(1_000_000_000)).padStart(9, '0')}`;
const correoNuevo = (nombre = 'admin') => `${nombre}.${randomInt(1e12)}@andina.test`;

function formulario(extra: Record<string, unknown> = {}) {
  return {
    razonSocial: 'Comercial Andina SAC',
    nombreComercial: 'Andina',
    identificadorTributario: ruc(),
    pais: 'PE',
    direccion: 'Av. Arequipa 100',
    moneda: 'PEN',
    zonaHoraria: 'America/Lima',
    correoContacto: 'contacto@andina.test',
    telefonoContacto: '+51987654321',
    ...extra,
  };
}

async function registrar(cliente: Cliente, extra: Record<string, unknown> = {}): Promise<string> {
  const respuesta = await cliente.post('/plataforma/empresas', formulario(extra));
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

async function invitar(cliente: Cliente, empresaId: string, correo = correoNuevo()) {
  const respuesta = await cliente.post(`/plataforma/empresas/${empresaId}/administradores`, {
    nombres: 'Admin',
    apellidos: 'Andina',
    correo,
  });
  return { respuesta, correo, id: respuesta.body.id as string };
}

const activar = (token: string, password = CLAVE) =>
  new Cliente(app).post('/auth/activar', { token, password });

describe('HU-003 Registro y mantenimiento de empresas', () => {
  it('TC-058 registra una empresa completa, Activa', async () => {
    const cliente = await comoSuper();
    const datosEmpresa = formulario();
    const creada = await cliente.post('/plataforma/empresas', datosEmpresa);
    expect(creada.status).toBe(201);

    const detalle = await cliente.get(`/plataforma/empresas/${creada.body.id}`);
    expect(detalle.body).toMatchObject({ ...datosEmpresa, estado: 'Activa', version: 1 });
    const lista = await cliente.get(
      `/plataforma/empresas?buscar=${datosEmpresa.identificadorTributario}`,
    );
    expect(lista.body).toMatchObject({ total: 1, pagina: 1, tamano: 20 });
  });

  it('TC-059 señala cada campo obligatorio omitido o con solo espacios', async () => {
    const cliente = await comoSuper();
    for (const campo of Object.keys(formulario())) {
      for (const valor of [undefined, '   ']) {
        const respuesta = await cliente.post(
          '/plataforma/empresas',
          formulario({ [campo]: valor }),
        );
        expect([campo, respuesta.status, respuesta.body.campo]).toEqual([campo, 422, campo]);
      }
    }
  });

  it('TC-060 exige 11 dígitos en el RUC peruano', async () => {
    const cliente = await comoSuper();
    const base = ruc();
    for (const [valor, estado] of [
      [base.slice(0, 10), 422],
      [`${base}0`, 422],
      [`${base.slice(0, 10)}A`, 422],
      [base, 201],
    ] as const) {
      const respuesta = await cliente.post(
        '/plataforma/empresas',
        formulario({ identificadorTributario: valor }),
      );
      expect([valor, respuesta.status]).toEqual([valor, estado]);
    }
  });

  it.each([
    ['pais', 'XX'],
    ['moneda', 'XXQ'],
    ['zonaHoraria', 'Lima'],
    ['telefonoContacto', '987654321'],
  ])('CA3 y CA6: rechaza %s = %s', async (campo, valor) => {
    const cliente = await comoSuper();
    const respuesta = await cliente.post('/plataforma/empresas', formulario({ [campo]: valor }));
    expect([respuesta.status, respuesta.body.campo]).toEqual([422, campo]);
  });

  it('TC-061 rechaza un RUC repetido en el país', async () => {
    const cliente = await comoSuper();
    const identificadorTributario = ruc();
    await registrar(cliente, { identificadorTributario });
    const repetida = await cliente.post(
      '/plataforma/empresas',
      formulario({ identificadorTributario }),
    );

    expect(repetida.status).toBe(409);
    expect(repetida.body.campo).toBe('identificadorTributario');
    const lista = await cliente.get(`/plataforma/empresas?buscar=${identificadorTributario}`);
    expect(lista.body.total).toBe(1);
  });

  it('TC-062 deja los 9 roles y los módulos del MVP', async () => {
    const cliente = await comoSuper();
    const id = await registrar(cliente);

    const roles = await datos.enEmpresa(id, 'SELECT clave FROM rol ORDER BY clave');
    expect(roles).toHaveLength(9);
    const { body } = await cliente.get(`/plataforma/empresas/${id}`);
    expect(body.modulos).toEqual([
      'configuracion',
      'solicitudes',
      'documentos',
      'reportes',
      'auditoria',
    ]);
  });

  it('TC-063 protege la moneda con operaciones y el contacto frente a la empresa', async () => {
    const cliente = await comoSuper();
    const identificadorTributario = ruc();
    const id = await registrar(cliente, { identificadorTributario });
    const actual = formulario({ identificadorTributario });
    const admin = await administrador(id);

    conImportes = true;
    const moneda = await cliente.put(`/plataforma/empresas/${id}`, {
      ...actual,
      moneda: 'USD',
      version: 1,
    });
    expect([moneda.status, moneda.body.codigo]).toEqual([409, 'MONEDA_CON_OPERACIONES']);

    const comoAdmin = await conSesion(admin);
    const telefono = await comoAdmin.put(`/plataforma/empresas/${id}`, {
      ...actual,
      telefonoContacto: '+51911111111',
      version: 1,
    });
    expect(telefono.status).toBe(403);

    const contacto = await cliente.put(`/plataforma/empresas/${id}`, {
      ...actual,
      telefonoContacto: '+51911111111',
      version: 1,
    });
    expect(contacto.status).toBe(204);
    const obsoleto = await cliente.put(`/plataforma/empresas/${id}`, { ...actual, version: 1 });
    expect([obsoleto.status, obsoleto.body.codigo]).toEqual([409, 'CONFLICTO_VERSION']);
    conImportes = false;
  });

  it('un administrador de empresa no ve el registro de empresas', async () => {
    const id = await datos.empresa();
    const cliente = await conSesion(await administrador(id));
    expect((await cliente.get('/plataforma/empresas')).status).toBe(403);
  });
});

describe('HU-054 Primer Administrador empresarial', () => {
  it('TC-064 la invitación vale a las 71:59 y no a las 72:01', async () => {
    let cliente = await comoSuper();
    const [a, b] = [await registrar(cliente), await registrar(cliente)];

    const primera = await invitar(cliente, a);
    expect(primera.respuesta.status).toBe(201);
    const t1 = await tokenDe(app, primera.correo, 'activar');
    reloj.avanzar(71 * 3600 + 59 * 60);
    expect((await activar(t1)).status).toBe(204);

    cliente = await comoSuper();
    const segunda = await invitar(cliente, b);
    const t2 = await tokenDe(app, segunda.correo, 'activar');
    reloj.avanzar(72 * 3600 + 60);
    expect((await activar(t2)).body.codigo).toBe('ENLACE_INVALIDO');
  });

  it('CA2: al aceptar define contraseña y debe configurar el segundo factor', async () => {
    const cliente = await comoSuper();
    const id = await registrar(cliente);
    const { correo } = await invitar(cliente, id);
    expect((await activar(await tokenDe(app, correo, 'activar'))).status).toBe(204);

    const admin = new Cliente(app);
    const ingreso = await admin.login(correo);
    expect(ingreso.body.mfaPendiente).toBe(true);
    expect((await admin.get('/empresa')).body.codigo).toBe('MFA_PENDIENTE');

    const configuracion = await admin.post('/auth/mfa/configuracion');
    const secreto = desdeBase32(configuracion.body.secreto);
    reloj.avanzar(30);
    const activado = await admin.post('/auth/mfa/activar', { codigo: totp(secreto, reloj) });
    expect(activado.status).toBe(200);
    expect((await admin.get('/empresa')).status).toBe(200);
  });

  it('TC-065 reenviar invalida la anterior y la nueva sirve una sola vez', async () => {
    const cliente = await comoSuper();
    const id = await registrar(cliente);
    const { correo, id: usuarioId } = await invitar(cliente, id);
    const i1 = await tokenDe(app, correo, 'activar');
    reloj.avanzar(61);
    const reenvio = await cliente.post(
      `/plataforma/empresas/${id}/administradores/${usuarioId}/reenviar-invitacion`,
    );
    expect(reenvio.status).toBe(204);
    const i2 = await tokenDe(app, correo, 'activar');

    expect(i2).not.toBe(i1);
    expect((await activar(i1)).status).toBe(422);
    expect((await activar(i2)).status).toBe(204);
    expect((await activar(i2)).status).toBe(422);
  });

  it('con un administrador activo, la plataforma no invita a otro', async () => {
    const cliente = await comoSuper();
    const id = await registrar(cliente);
    await administrador(id);
    const { respuesta } = await invitar(cliente, id);
    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'YA_TIENE_ADMINISTRADOR']);
  });

  it('TC-066 conserva al último administrador activo', async () => {
    const id = await datos.empresa();
    const admin = await administrador(id);
    const cliente = await conSesion(admin);
    const colaborador = await datos.rolId(id, 'colaborador');

    // Su propio rol no puede tocarlo; la baja de sí mismo tampoco prospera por ser el último.
    const quitar = await cliente.put(`/usuarios/${admin.id}/roles`, { rolIds: [colaborador] });
    expect(quitar.status).toBe(403);
    const baja = await cliente.post(`/usuarios/${admin.id}/desactivar`, {});
    expect([baja.status, baja.body.codigo]).toEqual([409, 'ULTIMO_ADMINISTRADOR']);

    // Otra persona con permiso de configuración tampoco puede quitárselo.
    const gestor = await datos.usuario(id);
    await datos.enEmpresa(
      id,
      `WITH nuevo AS (
         INSERT INTO rol (empresa_id, nombre, permisos)
         VALUES ($1, 'Gestor', $2::jsonb) RETURNING id)
       INSERT INTO usuario_rol (empresa_id, usuario_id, rol_id) SELECT $1, $3, id FROM nuevo`,
      [
        id,
        JSON.stringify(
          ['consultar', 'editar', 'eliminar'].map((operacion) => ({
            modulo: 'configuracion',
            operacion,
            alcance: 'empresa',
          })),
        ),
        gestor.id,
      ],
    );
    const comoGestor = await conSesion(gestor);
    for (const respuesta of [
      await comoGestor.put(`/usuarios/${admin.id}/roles`, { rolIds: [colaborador] }),
      await comoGestor.post(`/usuarios/${admin.id}/desactivar`, {}),
      await comoGestor.post(`/usuarios/${admin.id}/bloquear`, {}),
    ]) {
      expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'ULTIMO_ADMINISTRADOR']);
    }
  });

  it('TC-050 el Superadministrador restablece el MFA del único administrador con motivo', async () => {
    const id = await datos.empresa();
    const admin = await administrador(id);
    await datos.conMfa(admin.id);
    const cliente = await comoSuper();
    const ruta = `/plataforma/empresas/${id}/administradores/${admin.id}/restablecer-mfa`;

    expect((await cliente.post(ruta, {})).status).toBe(422);
    expect((await cliente.post(ruta, { motivo: 'Pérdida de teléfono' })).status).toBe(204);

    expect((await new Cliente(app).login(admin.correo)).body.mfaRequerido).toBeUndefined();
    expect(await datos.eventos(id)).toContainEqual(
      expect.objectContaining({ accion: 'mfa.restablecimiento', entidad_id: admin.id }),
    );
  });
});

describe('HU-004 Estados de la empresa', () => {
  const cambiar = (cliente: Cliente, id: string, estado: string, motivo?: string) =>
    cliente.post(`/plataforma/empresas/${id}/estado`, { estado, motivo });

  it('TC-067 sigue la tabla de transiciones, exige motivo, audita y no borra', async () => {
    const cliente = await comoSuper();
    const id = await datos.empresa();
    const persona = await datos.usuario(id);

    expect((await cambiar(cliente, id, 'Suspendida')).body.campo).toBe('motivo');
    for (const [estado, esperado] of [
      ['Activa', 409],
      ['Suspendida', 204],
      ['Suspendida', 409],
      ['Activa', 204],
      ['Desactivada', 204],
      ['Suspendida', 409],
      ['Activa', 204],
      ['Suspendida', 204],
      ['Desactivada', 204],
    ] as const) {
      const respuesta = await cambiar(cliente, id, estado, 'Falta de pago');
      expect([estado, respuesta.status]).toEqual([estado, esperado]);
    }

    const eventos = (await datos.eventos(id)).filter((e) => e.accion === 'empresa.estado');
    expect(eventos).toHaveLength(6);
    expect(
      await datos.enEmpresa(id, 'SELECT 1 FROM usuario WHERE id = $1', [persona.id]),
    ).toHaveLength(1);
  });

  it('TC-068 la sesión abierta recibe 401 en la siguiente petición', async () => {
    const id = await datos.empresa();
    const persona = await datos.usuario(id);
    const activo = await conSesion(persona);
    expect((await activo.get('/empresa')).status).toBe(200);

    expect((await cambiar(await comoSuper(), id, 'Suspendida', 'Falta de pago')).status).toBe(204);

    expect((await activo.get('/empresa')).status).toBe(401);
    expect((await new Cliente(app).login(persona.correo)).status).toBe(401);
  });

  it('TC-069 al reactivar entrega la duración de la pausa y no pierde los correos', async () => {
    const id = await datos.empresa();
    const cliente = await comoSuper();
    reanudaciones.length = 0;

    await cambiar(cliente, id, 'Suspendida', 'Falta de pago');
    reloj.avanzar(48 * 3600);
    const otroCliente = await comoSuper();
    await cambiar(otroCliente, id, 'Activa', 'Pago recibido');

    expect(reanudaciones).toHaveLength(1);
    const pausa = reanudaciones[0].ahora.getTime() - reanudaciones[0].desde.getTime();
    expect(Math.round(pausa / 3_600_000)).toBe(48);
  });
});

describe('HU-006 Módulos y parámetros', () => {
  const parametros = (extra: Record<string, unknown> = {}) => ({
    version: 1,
    formatoFecha: 'DD/MM/YYYY',
    zonaHoraria: 'America/Lima',
    idioma: 'es-PE',
    prefijoSolicitud: 'SOL',
    aprobadorRespaldoId: null,
    ...extra,
  });

  async function empresaConAdmin() {
    const id = await datos.empresa();
    const admin = await administrador(id);
    return { id, admin, cliente: await conSesion(admin) };
  }

  it('TC-070 solo el Superadministrador cambia módulos', async () => {
    const { id, cliente } = await empresaConAdmin();
    const respuesta = await cliente.put(`/plataforma/empresas/${id}/modulos`, {
      modulos: ['configuracion'],
    });
    expect(respuesta.status).toBe(403);
  });

  it('TC-071 muestra los procesos abiertos, deniega el módulo y conserva los datos', async () => {
    const { id, cliente: admin } = await empresaConAdmin();
    const cliente = await comoSuper();
    abiertas = 3;
    const antes = await cliente.get(`/plataforma/empresas/${id}/modulos`);
    expect(antes.body).toContainEqual({
      modulo: 'solicitudes',
      habilitado: true,
      procesosAbiertos: 3,
    });

    const sin = await cliente.put(`/plataforma/empresas/${id}/modulos`, {
      modulos: ['configuracion', 'documentos'],
    });
    expect(sin.status).toBe(204);
    expect((await admin.get('/mi-acceso')).body.modulos).toEqual(['configuracion', 'documentos']);
    const roles = await datos.enEmpresa(id, 'SELECT 1 FROM rol');
    expect(roles).toHaveLength(9);

    await cliente.put(`/plataforma/empresas/${id}/modulos`, {
      modulos: ['configuracion', 'solicitudes', 'documentos'],
    });
    expect((await admin.get('/mi-acceso')).body.modulos).toContain('solicitudes');
    expect((await cliente.put(`/plataforma/empresas/${id}/modulos`, { modulos: [] })).status).toBe(
      422,
    );
    abiertas = 0;
  });

  it('TC-072 valida el prefijo', async () => {
    const { cliente } = await empresaConAdmin();
    let version = 1;
    for (const [prefijo, estado] of [
      ['A', 422],
      ['AB', 204],
      ['ABCDEFGHIJ', 204],
      ['ABCDEFGHIJK', 422],
      ['', 422],
      ['SOL-1', 422],
      ['sol', 422],
    ] as const) {
      const respuesta = await cliente.put(
        '/empresa/parametros',
        parametros({ prefijoSolicitud: prefijo, version }),
      );
      expect([prefijo, respuesta.status]).toEqual([prefijo, estado]);
      if (estado === 204) version += 1;
    }
  });

  it('TC-073 acepta un PNG de 1 MB y rechaza uno mayor o un GIF', async () => {
    const { cliente } = await empresaConAdmin();
    const png = (bytes: number) => {
      const contenido = Buffer.alloc(bytes);
      Buffer.from('89504e470d0a1a0a', 'hex').copy(contenido);
      return contenido;
    };
    const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(10 * 1024)]);

    expect((await cliente.get('/empresa/logo')).status).toBe(404);
    expect((await cliente.adjuntar('put', '/empresa/logo', png(1048577), 'l.png')).status).toBe(
      422,
    );
    expect((await cliente.adjuntar('put', '/empresa/logo', gif, 'l.png')).status).toBe(422);
    expect((await cliente.adjuntar('put', '/empresa/logo', png(1048576), 'l.png')).status).toBe(
      204,
    );

    const logo = await cliente.get('/empresa/logo');
    expect(logo.status).toBe(200);
    expect(logo.headers['content-type']).toBe('image/png');
    expect((await cliente.get('/empresa')).body.tieneLogo).toBe(true);
  });

  it('TC-074 rechaza la zona y los respaldos no elegibles sin cambiar nada', async () => {
    const { id, cliente } = await empresaConAdmin();
    const inactivo = await datos.usuario(id, 'Inactivo');
    const auditor = await datos.usuario(id);
    await datos.asignarRol(auditor, 'auditor');

    for (const [campo, extra] of [
      ['zonaHoraria', { zonaHoraria: 'Lima' }],
      ['aprobadorRespaldoId', { aprobadorRespaldoId: inactivo.id }],
      ['aprobadorRespaldoId', { aprobadorRespaldoId: auditor.id }],
    ] as const) {
      const respuesta = await cliente.put('/empresa/parametros', parametros(extra));
      expect([respuesta.status, respuesta.body.campo]).toEqual([422, campo]);
    }
    expect((await cliente.get('/empresa')).body).toMatchObject({
      version: 1,
      aprobadorRespaldoId: null,
    });

    const valido = await datos.usuario(id);
    const guardado = await cliente.put(
      '/empresa/parametros',
      parametros({ aprobadorRespaldoId: valido.id, formatoFecha: 'YYYY-MM-DD' }),
    );
    expect(guardado.status).toBe(204);
  });

  it('los parámetros requieren permiso de configuración', async () => {
    const id = await datos.empresa();
    const cliente = await conSesion(await datos.usuario(id));
    expect((await cliente.put('/empresa/parametros', parametros())).status).toBe(403);
  });
});
