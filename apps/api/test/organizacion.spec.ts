// HU-012, HU-009, HU-008, HU-010 y HU-002: organigrama, roles, usuarios y accesos.
import './entorno-pruebas';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { type ClaveRol } from '../src/modules/accesos';
import { ProcesosDeOrganizacion } from '../src/modules/organizacion';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos, type UsuarioPrueba } from './soporte/datos';
import { tokenDe } from './soporte/identidad';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;

// Procesos que más adelante registran las solicitudes.
const areasConProcesos = new Set<string>();
const cambiosDeJefe: { areaId: string; jefeId: string | null }[] = [];

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  const procesos = app.get(ProcesosDeOrganizacion, { strict: false });
  procesos.alContarAbiertosDeArea((_, areaId) =>
    Promise.resolve(areasConProcesos.has(areaId) ? 1 : 0),
  );
  procesos.alCambiarJefe((_, areaId, jefeId) => {
    cambiosDeJefe.push({ areaId, jefeId });
    return Promise.resolve();
  });
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function conSesion(persona: UsuarioPrueba): Promise<Cliente> {
  const cliente = new Cliente(app);
  expect((await cliente.login(persona.correo)).status).toBe(200);
  return cliente;
}

async function persona(empresaId: string, ...roles: ClaveRol[]): Promise<UsuarioPrueba> {
  const nueva = await datos.usuario(empresaId);
  if (roles.length > 0) await datos.asignarRol(nueva, ...roles);
  return nueva;
}

/** Empresa con su administrador ya conectado. */
async function escenario() {
  const empresaId = await datos.empresa();
  const admin = await persona(empresaId, 'administrador', 'colaborador');
  return { empresaId, admin, cliente: await conSesion(admin) };
}

async function crearArea(
  cliente: Cliente,
  nombre: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const respuesta = await cliente.post('/areas', { nombre, ...extra });
  expect([nombre, respuesta.status]).toEqual([nombre, 201]);
  return respuesta.body.id as string;
}

const nuevoCorreo = () => `rosa.${randomInt(1e12)}@andina.test`;

interface RolVista {
  id: string;
  clave: string | null;
  nombre: string;
  permisos: object[];
  version: number;
}

interface UsuarioVista {
  estado: string;
  roles: { clave: string }[];
}

const claves = (usuario: UsuarioVista) => usuario.roles.map((r) => r.clave).sort();

const permisos = (modulo: string, operaciones: string[], alcance = 'empresa') =>
  operaciones.map((operacion) => ({ modulo, operacion, alcance }));

async function crearRol(
  cliente: Cliente,
  nombre: string,
  lista: object[],
  especiales: string[] = [],
): Promise<string> {
  const respuesta = await cliente.post('/roles', { nombre, permisos: lista, especiales });
  expect(respuesta.status).toBe(201);
  return respuesta.body.id as string;
}

describe('HU-012 Áreas, cargos y jerarquías', () => {
  it('TC-075 admite 6 niveles y rechaza el séptimo', async () => {
    const { cliente } = await escenario();
    let padreId: string | undefined;
    for (let n = 1; n <= 6; n += 1) {
      padreId = await crearArea(cliente, `Soporte N${n}`, { padreId });
    }
    const septimo = await cliente.post('/areas', { nombre: 'Soporte N7', padreId });
    expect([septimo.status, septimo.body.campo]).toEqual([422, 'padreId']);
  });

  it('TC-076 rechaza ciclos y nombres repetidos sin cambiar nada', async () => {
    const { cliente } = await escenario();
    const gerencia = await crearArea(cliente, 'Gerencia');
    const operaciones = await crearArea(cliente, 'Operaciones', { padreId: gerencia });
    const logistica = await crearArea(cliente, 'Logística', { padreId: operaciones });

    const ciclo = await cliente.put(`/areas/${gerencia}`, {
      nombre: 'Gerencia',
      padreId: logistica,
      version: 1,
    });
    expect(ciclo.status).toBe(409);
    const duplicada = await cliente.post('/areas', { nombre: 'logística', padreId: operaciones });
    expect(duplicada.status).toBe(409);
    // El mismo nombre sí vale bajo otro padre.
    await crearArea(cliente, 'Logística', { padreId: gerencia });

    const cargoA = await cliente.post('/cargos', { nombre: 'Gerente' });
    const cargoB = await cliente.post('/cargos', { nombre: 'Jefe', superiorId: cargoA.body.id });
    const cicloCargo = await cliente.put(`/cargos/${cargoA.body.id}`, {
      nombre: 'Gerente',
      superiorId: cargoB.body.id,
      version: 1,
    });
    expect(cicloCargo.status).toBe(409);

    const areas = await cliente.get('/areas');
    expect(areas.body).toContainEqual(
      expect.objectContaining({ id: gerencia, padreId: null, nivel: 1, version: 1 }),
    );
    expect(areas.body).toContainEqual(expect.objectContaining({ id: logistica, nivel: 3 }));
  });

  it('TC-077 solo un usuario activo puede ser jefe', async () => {
    const { empresaId, cliente } = await escenario();
    const inactivo = await datos.usuario(empresaId, 'Inactivo');
    const respuesta = await cliente.post('/areas', { nombre: 'Operaciones', jefeId: inactivo.id });
    expect([respuesta.status, respuesta.body.campo]).toEqual([422, 'jefeId']);
  });

  it('TC-078 no desactiva un área con usuarios, subáreas o procesos abiertos', async () => {
    const { empresaId, cliente } = await escenario();
    const conUsuario = await crearArea(cliente, 'Con usuario');
    const conSubarea = await crearArea(cliente, 'Con subárea');
    const subarea = await crearArea(cliente, 'Hija', { padreId: conSubarea });
    const conProceso = await crearArea(cliente, 'Con proceso');
    const alguien = await datos.usuario(empresaId);
    await datos.enEmpresa(empresaId, 'UPDATE usuario SET area_id = $1 WHERE id = $2', [
      conUsuario,
      alguien.id,
    ]);
    areasConProcesos.add(conProceso);

    const desactivar = (id: string, nombre: string, padreId: string | null = null) =>
      cliente.put(`/areas/${id}`, { nombre, padreId, activa: false, version: 1 });
    for (const [id, nombre] of [
      [conUsuario, 'Con usuario'],
      [conSubarea, 'Con subárea'],
      [conProceso, 'Con proceso'],
    ]) {
      const respuesta = await desactivar(id, nombre);
      expect([nombre, respuesta.status, respuesta.body.codigo]).toEqual([
        nombre,
        409,
        'AREA_EN_USO',
      ]);
    }
    expect((await desactivar(subarea, 'Hija', conSubarea)).status).toBe(204);
  });

  it('TC-079 avisa el cambio de jefe para trasladar las etapas', async () => {
    const { empresaId, cliente } = await escenario();
    const luis = await datos.usuario(empresaId);
    const pedro = await datos.usuario(empresaId);
    const area = await crearArea(cliente, 'Operaciones', { jefeId: luis.id });
    cambiosDeJefe.length = 0;

    const cambio = await cliente.put(`/areas/${area}`, {
      nombre: 'Operaciones',
      jefeId: pedro.id,
      version: 1,
    });
    expect(cambio.status).toBe(204);
    expect(cambiosDeJefe).toEqual([{ areaId: area, jefeId: pedro.id }]);
  });
});

describe('HU-009 Roles y permisos', () => {
  it('TC-081 y CA4: un cambio de roles rige desde la petición siguiente', async () => {
    const { empresaId, cliente } = await escenario();
    const luis = await persona(empresaId);
    const sesionLuis = await conSesion(luis);
    const alcance = async () =>
      (await sesionLuis.get('/mi-acceso')).body.permisos['solicitudes.consultar'] as string;

    expect(await alcance()).toBe('propios');
    const jefe = await datos.rolId(empresaId, 'jefe_area');
    await cliente.put(`/usuarios/${luis.id}/roles`, { rolIds: [jefe] });
    expect(await alcance()).toBe('area');
    await cliente.put(`/usuarios/${luis.id}/roles`, { rolIds: [] });
    expect(await alcance()).toBe('propios');
  });

  it('TC-082 no deja modificar los roles propios ni borrar un rol en uso', async () => {
    const { empresaId, admin, cliente } = await escenario();
    const analista = await datos.rolId(empresaId, 'analista');
    expect((await cliente.put(`/usuarios/${admin.id}/roles`, { rolIds: [analista] })).status).toBe(
      403,
    );

    await persona(empresaId, 'analista');
    const enUso = await cliente.delete(`/roles/${analista}`);
    expect([enUso.status, enUso.body.codigo]).toEqual([409, 'ROL_EN_USO']);
    const gerente = await datos.rolId(empresaId, 'gerente');
    expect((await cliente.delete(`/roles/${gerente}`)).status).toBe(204);
    const auditor = await datos.rolId(empresaId, 'auditor');
    expect((await cliente.delete(`/roles/${auditor}`)).body.codigo).toBe('ROL_DE_SISTEMA');
  });

  it('TC-083 el Auditor es de solo lectura y su rol no admite escritura', async () => {
    const { empresaId, cliente } = await escenario();
    const carlos = await persona(empresaId, 'auditor');
    const sesion = await conSesion(carlos);

    const acceso = await sesion.get('/mi-acceso');
    expect(acceso.body.auditorPuro).toBe(true);
    expect(acceso.body.permisos['solicitudes.crear']).toBeUndefined();

    const roles = (await cliente.get('/roles')).body as RolVista[];
    const auditor = roles.find((r) => r.clave === 'auditor') as RolVista;
    const ampliado = await cliente.put(`/roles/${auditor.id}`, {
      nombre: auditor.nombre,
      permisos: [...auditor.permisos, ...permisos('solicitudes', ['crear'])],
      especiales: [],
      version: auditor.version,
    });
    expect([ampliado.status, ampliado.body.codigo]).toEqual([403, 'ROL_DE_SISTEMA']);
  });

  it('TC-084 nadie se otorga permisos que no tiene', async () => {
    const { empresaId, cliente } = await escenario();
    const gestorRol = await crearRol(
      cliente,
      'Gestor de roles',
      permisos('configuracion', ['consultar', 'crear', 'editar']),
    );
    const rosa = await persona(empresaId);
    await cliente.put(`/usuarios/${rosa.id}/roles`, { rolIds: [gestorRol] });
    const sesion = await conSesion(rosa);

    const exportador = await crearRol(sesion, 'Exportador', permisos('solicitudes', ['exportar']));
    const asignarse = await sesion.put(`/usuarios/${rosa.id}/roles`, {
      rolIds: [gestorRol, exportador],
    });
    expect(asignarse.status).toBe(403);
    // Tampoco ampliando un rol que ya tiene.
    const ampliar = await sesion.put(`/roles/${gestorRol}`, {
      nombre: 'Gestor de roles',
      permisos: [
        ...permisos('configuracion', ['consultar', 'crear', 'editar']),
        ...permisos('solicitudes', ['exportar']),
      ],
      especiales: [],
      version: 1,
    });
    expect(ampliar.status).toBe(403);
    expect((await sesion.get('/mi-acceso')).body.permisos['solicitudes.exportar']).toBeUndefined();
  });

  it('el alta y la edición de roles se validan y auditan', async () => {
    const { empresaId, cliente } = await escenario();
    const id = await crearRol(cliente, 'Consulta', permisos('reportes', ['consultar']));
    const duplicado = await cliente.post('/roles', {
      nombre: 'consulta',
      permisos: [],
      especiales: [],
    });
    expect(duplicado.status).toBe(409);
    const invalido = await cliente.post('/roles', {
      nombre: 'Otro',
      permisos: permisos('nomina', ['consultar']),
      especiales: [],
    });
    expect(invalido.status).toBe(422);
    const editar = { nombre: 'Consulta', permisos: [], especiales: ['documentos.sensibles'] };
    expect((await cliente.put(`/roles/${id}`, { ...editar, version: 1 })).status).toBe(204);
    expect((await cliente.put(`/roles/${id}`, { ...editar, version: 1 })).status).toBe(409);
    const eventos = await datos.eventos(empresaId);
    expect(eventos.map((e) => e.accion)).toEqual(
      expect.arrayContaining(['rol.creacion', 'rol.modificacion']),
    );
  });
});

describe('HU-008 Gestión e invitación de usuarios', () => {
  const invitacion = (extra: Record<string, unknown> = {}) => ({
    nombres: 'Rosa',
    apellidos: 'Quispe',
    correo: nuevoCorreo(),
    ...extra,
  });

  it('TC-085 invita, queda Invitado y al aceptar pasa a Activo con Colaborador', async () => {
    const { empresaId, cliente } = await escenario();
    const area = await crearArea(cliente, 'Operaciones');
    const analista = await datos.rolId(empresaId, 'analista');
    const nueva = invitacion({ areaId: area, rolIds: [analista] });
    const creada = await cliente.post('/usuarios', nueva);
    expect(creada.status).toBe(201);

    const ver = async () => (await cliente.get(`/usuarios/${creada.body.id}`)).body as UsuarioVista;
    expect((await ver()).estado).toBe('Invitado');
    const activada = await new Cliente(app).post('/auth/activar', {
      token: await tokenDe(app, nueva.correo, 'activar'),
      password: CLAVE,
    });
    expect(activada.status).toBe(204);
    const final = await ver();
    expect(final).toMatchObject({ estado: 'Activo', areaId: area });
    expect(claves(final)).toEqual(['analista', 'colaborador']);
    expect((await new Cliente(app).login(nueva.correo)).status).toBe(200);

    const lista = await cliente.get(`/usuarios?buscar=${encodeURIComponent(nueva.correo)}`);
    expect(lista.body.total).toBe(1);
  });

  it('CA1: quien tiene solo el rol Auditor no recibe Colaborador', async () => {
    const { empresaId, cliente } = await escenario();
    const auditor = await datos.rolId(empresaId, 'auditor');
    const creada = await cliente.post('/usuarios', invitacion({ rolIds: [auditor] }));
    const { body } = await cliente.get(`/usuarios/${creada.body.id}`);
    expect(claves(body as UsuarioVista)).toEqual(['auditor']);
  });

  it('TC-086 rechaza un correo de otra empresa sin nombrarla', async () => {
    const { cliente } = await escenario();
    const ajeno = await datos.usuario(await datos.empresa());
    const antes = (await cliente.get('/usuarios')).body.total;
    const respuesta = await cliente.post(
      '/usuarios',
      invitacion({ correo: ajeno.correo.toUpperCase() }),
    );

    expect([respuesta.status, respuesta.body.campo]).toEqual([409, 'correo']);
    expect(respuesta.body.mensaje).not.toContain('Empresa');
    expect((await cliente.get('/usuarios')).body.total).toBe(antes);
  });

  it('TC-087 una invitación anulada deja de servir y se puede reactivar con otra', async () => {
    const { cliente } = await escenario();
    const nueva = invitacion();
    const { body } = await cliente.post('/usuarios', nueva);
    const token = await tokenDe(app, nueva.correo, 'activar');

    expect((await cliente.post(`/usuarios/${body.id}/anular-invitacion`)).status).toBe(204);
    const usar = await new Cliente(app).post('/auth/activar', { token, password: CLAVE });
    expect(usar.status).toBe(422);

    reloj.avanzar(61);
    expect((await cliente.post(`/usuarios/${body.id}/reactivar`)).status).toBe(204);
    expect((await cliente.get(`/usuarios/${body.id}`)).body.estado).toBe('Invitado');
    expect(await tokenDe(app, nueva.correo, 'activar')).not.toBe(token);
  });

  it('TC-088 advierte las responsabilidades y permite la baja urgente con motivo', async () => {
    const { empresaId, cliente } = await escenario();
    const luis = await persona(empresaId);
    await crearArea(cliente, 'Operaciones', { jefeId: luis.id });
    await datos.enEmpresa(empresaId, 'UPDATE empresa SET aprobador_respaldo_id = $1', [luis.id]);

    const pendientes = await cliente.get(`/usuarios/${luis.id}/pendientes`);
    expect(pendientes.body).toEqual([
      'Jefatura del área Operaciones',
      'Aprobador de respaldo de la empresa',
    ]);
    const ruta = `/usuarios/${luis.id}/desactivar`;
    expect((await cliente.post(ruta, {})).body.codigo).toBe('TIENE_RESPONSABILIDADES');
    const sinMotivo = await cliente.post(ruta, { urgente: true, motivo: '  ' });
    expect([sinMotivo.status, sinMotivo.body.campo]).toEqual([422, 'motivo']);
    expect((await cliente.post(ruta, { urgente: true, motivo: 'Cese inmediato' })).status).toBe(
      204,
    );

    const alertas = await cliente.get('/alertas-organizacion');
    expect(alertas.body).toHaveLength(1);
    expect(alertas.body[0]).toMatchObject({ usuarioId: luis.id, motivo: 'Cese inmediato' });
    expect(
      (await cliente.post(`/alertas-organizacion/${alertas.body[0].id}/resolver`)).status,
    ).toBe(204);
  });

  it('TC-089 y TC-093: dos administradores que se dan de baja a la vez dejan uno', async () => {
    for (const accion of ['desactivar', 'bloquear']) {
      const { empresaId, admin, cliente } = await escenario();
      const otro = await persona(empresaId, 'administrador', 'colaborador');
      const sesionOtro = await conSesion(otro);

      const [a, b] = await Promise.all([
        cliente.post(`/usuarios/${otro.id}/${accion}`, {}),
        sesionOtro.post(`/usuarios/${admin.id}/${accion}`, {}),
      ]);

      // La segunda falla por ser el último, o porque su sesión ya se cerró.
      expect([a.status, b.status].filter((s) => s === 204)).toHaveLength(1);
      const activos = await datos.sinEmpresa(
        `SELECT 1 FROM identidad.cuenta WHERE empresa_id = $1 AND estado = 'Activo'`,
        [empresaId],
      );
      expect(activos).toHaveLength(1);
    }
  });

  it('TC-090 al reactivar no hereda sesiones y conserva el historial', async () => {
    const { empresaId, cliente } = await escenario();
    const rosa = await persona(empresaId);
    const anterior = await conSesion(rosa);

    expect((await cliente.post(`/usuarios/${rosa.id}/desactivar`, {})).status).toBe(204);
    expect((await cliente.post(`/usuarios/${rosa.id}/reactivar`)).status).toBe(204);

    expect((await anterior.get('/perfil')).status).toBe(401);
    expect((await new Cliente(app).login(rosa.correo)).status).toBe(200);
    const eventos = await datos.eventos(empresaId);
    expect(eventos.filter((e) => e.accion === 'usuario.estado')).toHaveLength(2);
  });
});

describe('HU-010 Revocación de sesiones y bloqueo', () => {
  it('TC-091 revocar corta de inmediato y permite volver a ingresar', async () => {
    const { empresaId, cliente } = await escenario();
    const rosa = await persona(empresaId);
    const sesion = await conSesion(rosa);
    reloj.avanzar(60);

    expect((await cliente.post(`/usuarios/${rosa.id}/revocar-sesiones`)).status).toBe(204);
    expect((await sesion.get('/perfil')).status).toBe(401);
    expect((await new Cliente(app).login(rosa.correo)).status).toBe(200);
    expect(await datos.eventos(empresaId)).toContainEqual(
      expect.objectContaining({ accion: 'sesion.revocacion', entidad_id: rosa.id }),
    );
  });

  it('TC-092 el bloqueo manual no vence y el temporal se puede levantar o endurecer', async () => {
    const { empresaId, cliente } = await escenario();
    const activa = await persona(empresaId);
    const temporal = await persona(empresaId);
    for (let i = 0; i < 5; i += 1) await new Cliente(app).login(temporal.correo, 'mala');
    expect((await cliente.get(`/usuarios/${temporal.id}`)).body.bloqueadoTemporalmente).toBe(true);

    for (const u of [activa, temporal]) {
      expect((await cliente.post(`/usuarios/${u.id}/bloquear`, {})).status).toBe(204);
    }
    reloj.avanzar(16 * 60);
    const admin2 = await persona(empresaId, 'administrador', 'colaborador');
    const gestion = await conSesion(admin2);
    for (const u of [activa, temporal]) {
      expect((await new Cliente(app).login(u.correo)).status).toBe(401);
      expect((await gestion.post(`/usuarios/${u.id}/desbloquear`)).status).toBe(204);
      expect((await new Cliente(app).login(u.correo)).status).toBe(200);
    }
  });

  it('TC-093 nadie se bloquea a sí mismo', async () => {
    const { admin, cliente } = await escenario();
    const respuesta = await cliente.post(`/usuarios/${admin.id}/bloquear`, {});
    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'ACCION_SOBRE_SI_MISMO']);
  });

  it('TC-047 al asignar el rol Administrador se exige el segundo factor', async () => {
    const { empresaId, cliente } = await escenario();
    const luis = await persona(empresaId);
    const sesion = await conSesion(luis);
    const rol = await datos.rolId(empresaId, 'administrador');

    expect((await cliente.put(`/usuarios/${luis.id}/roles`, { rolIds: [rol] })).status).toBe(204);

    expect((await sesion.get('/usuarios')).body.codigo).toBe('MFA_PENDIENTE');
    expect((await new Cliente(app).login(luis.correo)).body.mfaPendiente).toBe(true);
  });

  it('TC-051 solo un administrador restablece el segundo factor de otro usuario', async () => {
    const { empresaId, admin, cliente } = await escenario();
    const luis = await persona(empresaId);
    await datos.conMfa(luis.id);
    const ana = await conSesion(await persona(empresaId));
    const ruta = `/usuarios/${luis.id}/restablecer-mfa`;

    expect((await ana.post(ruta, { motivo: 'x' })).status).toBe(403);
    expect((await cliente.post(ruta, { motivo: 'Pérdida de teléfono' })).status).toBe(204);
    expect((await new Cliente(app).login(luis.correo)).body.mfaRequerido).toBeUndefined();
    const propio = await cliente.post(`/usuarios/${admin.id}/restablecer-mfa`, { motivo: 'x' });
    expect(propio.status).toBe(409);
    expect(await datos.eventos(empresaId)).toContainEqual(
      expect.objectContaining({ accion: 'mfa.restablecimiento', entidad_id: luis.id }),
    );
  });
});

describe('HU-002 Acceso según módulos y permisos', () => {
  it('TC-094 y TC-095: sin permiso no hay configuración y el intento se audita', async () => {
    const { empresaId } = await escenario();
    const ana = await persona(empresaId);
    const sesion = await conSesion(ana);

    const { body } = await sesion.get('/mi-acceso');
    expect(
      Object.keys(body.permisos).filter((p) => /^(configuracion|auditoria)\./.test(p)),
    ).toEqual([]);
    const directo = await sesion.get('/usuarios');
    expect(directo.status).toBe(403);
    expect(await datos.eventos(empresaId, ana.id)).toContainEqual(
      expect.objectContaining({
        accion: 'acceso.denegado',
        correlacion_id: directo.body.correlacionId,
      }),
    );
  });

  it('un recurso de otra empresa responde 404', async () => {
    const { cliente } = await escenario();
    const ajeno = await datos.usuario(await datos.empresa());
    expect((await cliente.get(`/usuarios/${ajeno.id}`)).status).toBe(404);
    expect((await cliente.get('/usuarios/no-es-un-id')).status).toBe(404);
    expect((await cliente.post(`/usuarios/${ajeno.id}/desactivar`, {})).status).toBe(404);
  });

  it('cada persona edita su perfil sin cambiar su área ni sus roles', async () => {
    const { empresaId } = await escenario();
    const ana = await conSesion(await persona(empresaId));
    const antes = (await ana.get('/perfil')).body;

    const respuesta = await ana.put('/perfil', {
      nombres: '  Ana María  ',
      apellidos: 'Pérez Ñahui',
      version: antes.version,
    });
    expect(respuesta.status).toBe(204);
    expect((await ana.get('/perfil')).body).toMatchObject({
      nombres: 'Ana María',
      apellidos: 'Pérez Ñahui',
      areaId: antes.areaId,
    });
    const intruso = await ana.put('/perfil', {
      nombres: 'a',
      apellidos: 'b',
      rolIds: [],
      version: 2,
    });
    expect(intruso.status).toBe(422);
  });
});
