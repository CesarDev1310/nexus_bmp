// HU-067 y HU-047 (bitácora), HU-011 (actividad), HU-073 (datos personales) y HU-057 (cierre).
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { strFromU8, unzipSync } from 'fflate';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import {
  aprueba,
  borrador,
  conectar,
  crearTipo,
  decidir,
  detalle,
  enviada,
  escenario,
  type Escenario,
  persona,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let otra: Escenario;
let admin: Cliente;
let adminOtra: Cliente;
let carlos: Cliente;
let ana: Cliente;
let luis: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  otra = await escenario(datos);
  admin = await conectar(app, e.admin);
  adminOtra = await conectar(app, otra.admin);
  carlos = await conectar(app, e.carlos);
  ana = await conectar(app, e.ana);
  luis = await conectar(app, e.luis);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

interface Entrada {
  usuarioId: string | null;
  usuario: string;
  accion: string;
  entidad: string;
  entidadId: string | null;
  resultado: string;
  ip: string | null;
  fecha: string;
  detalle: { cambios?: { campo: string; antes: string | null; despues: string | null }[] } | null;
}

async function bitacora(cliente: Cliente, criterios: Record<string, string> = {}) {
  const respuesta = await cliente.get(
    `/auditoria?${new URLSearchParams({ tamano: '100', ...criterios }).toString()}`,
  );
  expect(respuesta.status).toBe(200);
  return respuesta.body as { elementos: Entrada[]; total: number };
}

const dia = (desfase = 0): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(
    new Date(reloj.ahora().getTime() + desfase * 86_400_000),
  );

/** Cambia el apellido de un usuario desde la administración. */
async function renombrar(cliente: Cliente, id: string, apellidos: string): Promise<void> {
  const actual = (await cliente.get(`/usuarios/${id}`)).body;
  const respuesta = await cliente.put(`/usuarios/${id}`, {
    nombres: actual.nombres,
    apellidos,
    areaId: actual.areaId,
    cargoId: actual.cargoId,
    version: actual.version,
  });
  expect(respuesta.status).toBe(204);
}

describe('HU-067 Valores anteriores y nuevos', () => {
  it('guarda solo los campos cambiados', async () => {
    await renombrar(admin, e.ana.id, 'Quispe');

    const { elementos } = await bitacora(carlos, { accion: 'usuario.modificacion' });
    expect(elementos).toHaveLength(1);
    expect(elementos[0].entidadId).toBe(e.ana.id);
    expect(elementos[0].usuarioId).toBe(e.admin.id);
    expect(elementos[0].detalle?.cambios).toEqual([
      { campo: 'apellidos', antes: 'Pérez', despues: 'Quispe' },
    ]);
  });

  it('registra los cambios de roles y de flujo', async () => {
    const colaborador = await datos.rolId(e.empresaId, 'colaborador');
    const analista = await datos.rolId(e.empresaId, 'analista');
    await admin.put(`/usuarios/${e.rosa.id}/roles`, { rolIds: [colaborador, analista] });
    await crearTipo(admin, { etapas: [aprueba(e.luis)] });

    const roles = await bitacora(carlos, { entidad: 'usuario', usuarioId: e.admin.id });
    const cambio = roles.elementos.find((x) =>
      x.detalle?.cambios?.some((c) => c.campo === 'roles'),
    );
    expect(cambio?.detalle?.cambios?.[0].despues).toContain('Analista administrativo');
    const todo = await bitacora(carlos, { usuarioId: e.admin.id });
    expect(todo.elementos.some((x) => x.detalle?.cambios?.some((c) => c.campo === 'etapas'))).toBe(
      true,
    );
  });
});

describe('HU-047 Consulta de auditoría', () => {
  it('CA1: filtra por fecha, usuario, entidad, acción y resultado', async () => {
    await renombrar(admin, e.ana.id, 'Quispe');
    expect((await ana.get('/auditoria')).status).toBe(403);

    const porAccion = await bitacora(carlos, { accion: 'usuario.modificacion' });
    expect(porAccion.total).toBe(1);
    const denegados = await bitacora(carlos, { resultado: 'denegado' });
    expect(denegados.elementos.map((x) => x.usuarioId)).toContain(e.ana.id);
    expect(denegados.elementos.every((x) => x.resultado === 'denegado')).toBe(true);
    const deAna = await bitacora(carlos, { usuarioId: e.ana.id });
    expect(deAna.total).toBeGreaterThan(0);
    expect(deAna.elementos.every((x) => x.usuarioId === e.ana.id)).toBe(true);
    expect((await bitacora(carlos, { entidad: 'usuario' })).total).toBeGreaterThan(0);
    expect((await bitacora(carlos, { desde: dia(), hasta: dia() })).total).toBeGreaterThan(0);
    expect((await bitacora(carlos, { desde: dia(1) })).total).toBe(0);
    expect((await bitacora(carlos, { hasta: dia(-1) })).total).toBe(0);
    expect((await carlos.get('/auditoria?resultado=otro')).status).toBe(422);
    expect((await carlos.get('/auditoria?desde=ayer')).status).toBe(422);

    const paginada = await carlos.get('/auditoria?tamano=1&pagina=2');
    expect(paginada.body.elementos).toHaveLength(1);

    const opciones = await carlos.get('/auditoria/opciones');
    expect(opciones.body.acciones).toContain('usuario.modificacion');
    const personas = (opciones.body.usuarios as { id: string }[]).map((u) => u.id);
    expect(personas).toContain(e.ana.id);
    expect(personas).not.toContain(otra.ana.id);
  });

  it('CA2: la consulta y la exportación se auditan y exigen permiso', async () => {
    await renombrar(admin, e.ana.id, 'Quispe');
    await bitacora(carlos);
    const consultas = await bitacora(carlos, { accion: 'auditoria.consulta' });
    expect(consultas.total).toBeGreaterThanOrEqual(1);
    expect(consultas.elementos[0].usuarioId).toBe(e.carlos.id);

    const csv = await carlos.post('/auditoria/exportar', {
      formato: 'csv',
      accion: 'usuario.modificacion',
    });
    expect(csv.status).toBe(200);
    const lineas = csv.text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lineas[0].startsWith('Fecha,Usuario,Acción,Entidad')).toBe(true);
    expect(lineas).toHaveLength(2);
    expect(lineas[1]).toContain('usuario.modificacion');

    const libro = await carlos.descargar('/auditoria/exportar', { formato: 'xlsx' });
    const hoja = strFromU8(unzipSync(libro.body as Buffer)['xl/worksheets/sheet1.xml']);
    expect(hoja).toContain('usuario.modificacion');
    expect((await bitacora(carlos, { accion: 'auditoria.exportacion' })).total).toBe(2);

    expect((await ana.post('/auditoria/exportar', { formato: 'csv' })).status).toBe(403);
    expect((await ana.get('/auditoria/opciones')).status).toBe(403);
  });

  it('no mezcla empresas', async () => {
    await renombrar(admin, e.ana.id, 'Quispe');

    const ajena = await bitacora(adminOtra);
    const propios = new Set([e.admin.id, e.ana.id, e.carlos.id, e.luis.id]);
    expect(ajena.elementos.some((x) => propios.has(x.usuarioId ?? ''))).toBe(false);
    expect((await bitacora(adminOtra, { usuarioId: e.admin.id })).total).toBe(0);
    const csv = await adminOtra.post('/auditoria/exportar', { formato: 'csv' });
    expect(csv.text).not.toContain('Quispe');
  });
});

describe('HU-011 Actividad de un usuario', () => {
  it('muestra su cronología filtrable, solo dentro de la empresa y con permiso', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    reloj.avanzar(5);
    await enviada(ana, tipo);

    const ruta = `/usuarios/${e.ana.id}/actividad`;
    const todo = await admin.get(ruta);
    expect(todo.status).toBe(200);
    const entradas = todo.body.elementos as Entrada[];
    expect(entradas.every((x) => x.usuarioId === e.ana.id)).toBe(true);
    expect(entradas.map((x) => x.accion)).toEqual(
      expect.arrayContaining(['solicitud.creacion', 'solicitud.envio']),
    );
    const fechas = entradas.map((x) => x.fecha);
    expect(fechas).toEqual([...fechas].sort().reverse());

    const envios = await admin.get(`${ruta}?accion=solicitud.envio&desde=${dia()}&hasta=${dia()}`);
    expect(envios.body.total).toBe(1);
    expect((await admin.get(`${ruta}?desde=${dia(1)}`)).body.total).toBe(0);

    expect((await luis.get(ruta)).status).toBe(403);
    expect((await adminOtra.get(ruta)).status).toBe(404);
    expect((await bitacora(carlos, { accion: 'auditoria.consulta' })).total).toBeGreaterThan(0);
  });
});

describe('HU-073 Datos personales', () => {
  const exportar = (cliente: Cliente, id: string, formato = 'csv') =>
    cliente.post(`/usuarios/${id}/datos-personales/exportar`, { formato });
  const suprimir = (cliente: Cliente, id: string, correo: string, irreversible = true) =>
    cliente.post(`/usuarios/${id}/datos-personales/suprimir`, { correo, irreversible });
  const desactivar = async (id: string) => {
    const respuesta = await admin.post(`/usuarios/${id}/desactivar`, {});
    expect(respuesta.status).toBe(204);
  };

  it('CA1: exporta en formato legible lo que se guarda sobre la persona', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const solicitud = await enviada(ana, tipo);
    const { codigo } = await detalle(ana, solicitud);

    const csv = await exportar(admin, e.ana.id);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-disposition']).toContain('datos-personales.csv');
    expect(csv.text).toContain(e.ana.correo);
    expect(csv.text).toContain('Pérez');
    expect(csv.text).toContain('Operaciones');
    expect(csv.text).toContain(codigo);
    expect(csv.text).toContain('solicitud.envio');
    expect(csv.text).not.toContain(e.luis.correo);
    expect(csv.text).not.toContain('argon2');
    expect((await exportar(admin, e.ana.id, 'xlsx')).status).toBe(200);

    expect((await exportar(carlos, e.ana.id)).status).toBe(403);
    expect((await exportar(adminOtra, e.ana.id)).status).toBe(404);
    expect((await bitacora(carlos, { accion: 'datos_personales.exportacion' })).total).toBe(2);
  });

  it('CA2: exige usuario inactivo y confirmación doble', async () => {
    const activo = await suprimir(admin, e.ana.id, e.ana.correo);
    expect([activo.status, activo.body.codigo]).toEqual([409, 'USUARIO_ACTIVO']);
    const propio = await suprimir(admin, e.admin.id, e.admin.correo);
    expect([propio.status, propio.body.codigo]).toEqual([409, 'ACCION_SOBRE_SI_MISMO']);

    await desactivar(e.ana.id);
    expect((await suprimir(admin, e.ana.id, e.luis.correo)).body.campo).toBe('correo');
    expect((await suprimir(admin, e.ana.id, e.ana.correo, false)).body.campo).toBe('irreversible');
    expect((await suprimir(carlos, e.ana.id, e.ana.correo)).status).toBe(403);
    expect((await suprimir(adminOtra, e.ana.id, e.ana.correo)).status).toBe(404);
    expect((await admin.get(`/usuarios/${e.ana.id}`)).body.correo).toBe(e.ana.correo);
  });

  it('CA2: anonimiza sin romper referencias', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const solicitud = await enviada(ana, tipo);
    await decidir(luis, solicitud, 'aprobar');
    await renombrar(admin, e.ana.id, 'Quispe');
    await desactivar(e.ana.id);

    expect((await suprimir(admin, e.ana.id, e.ana.correo)).status).toBe(204);

    const usuario = (await admin.get(`/usuarios/${e.ana.id}`)).body;
    expect(usuario.apellidos).toContain('anonimizado');
    expect(usuario.correo).not.toBe(e.ana.correo);
    expect(usuario.anonimizado).toBe(true);

    const vista = (await admin.get(`/solicitudes/${solicitud}`)).body;
    expect(JSON.stringify(vista)).toContain('anonimizado');
    expect(vista.estado).toBe('Aprobada');

    // Ni el correo ni el nombre anterior quedan en la auditoría o en la bandeja.
    const guardado = await datos.enEmpresa<{ texto: string }>(
      e.empresaId,
      `SELECT coalesce(string_agg(to_jsonb(c)::text, ' '), '') AS texto FROM auditoria_contexto c`,
    );
    expect(guardado[0].texto).not.toContain('Quispe');
    expect(guardado[0].texto).not.toContain(e.ana.correo);
    const [{ n }] = await datos.sinEmpresa<{ n: number }>(
      'SELECT count(*)::int AS n FROM cola.correo WHERE destinatario = $1',
      [e.ana.correo],
    );
    expect(n).toBe(0);
    const deAna = await bitacora(carlos, { usuarioId: e.ana.id });
    expect(deAna.total).toBeGreaterThan(0);
    expect(deAna.elementos.every((x) => x.ip === null)).toBe(true);
    expect((await new Cliente(app).login(e.ana.correo)).status).toBe(401);

    for (const accion of ['reactivar']) {
      const respuesta = await admin.post(`/usuarios/${e.ana.id}/${accion}`);
      expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'USUARIO_ANONIMIZADO']);
    }
    expect((await suprimir(admin, e.ana.id, usuario.correo)).body.codigo).toBe(
      'USUARIO_ANONIMIZADO',
    );
    expect((await bitacora(carlos, { accion: 'datos_personales.anonimizacion' })).total).toBe(1);
  });
});

describe('HU-057 Cierre de solicitudes', () => {
  let analista: Cliente;
  let tipo: string;

  beforeEach(async () => {
    const nadia = await persona(datos, e.empresaId, 'Nadia', ['analista', 'colaborador']);
    analista = await conectar(app, nadia);
    tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
  });

  const cerrar = async (cliente: Cliente, id: string) => {
    const { version } = await detalle(admin, id);
    return cliente.post(`/solicitudes/${id}/cerrar`, { version });
  };

  const modificar = async (cliente: Cliente, id: string, extra: Record<string, unknown> = {}) => {
    const { version } = await detalle(admin, id);
    return cliente.put(`/solicitudes/${id}/cerrada`, {
      version,
      asunto: 'Compra de útiles de oficina',
      valores: { monto: { monto: '260.00' } },
      motivo: 'Se ajustó al comprobante',
      ...extra,
    });
  };

  it('CA1: solo cierra lo Aprobado o Rechazado, y queda en el historial', async () => {
    const enBorrador = await borrador(ana, tipo);
    const enRevision = await enviada(ana, tipo);
    const aprobada = await enviada(ana, tipo);
    await decidir(luis, aprobada, 'aprobar');
    const rechazada = await enviada(ana, tipo);
    await decidir(luis, rechazada, 'rechazar', 'No procede');

    expect((await cerrar(analista, enRevision)).status).toBe(409);
    // Un borrador ajeno ni siquiera es visible.
    expect([404, 409]).toContain(
      (
        await analista.post(`/solicitudes/${enBorrador}/cerrar`, {
          version: 1,
        })
      ).status,
    );
    expect((await cerrar(ana, aprobada)).status).toBe(403);
    expect((await detalle(analista, aprobada)).acciones.cerrar).toBe(true);

    for (const id of [aprobada, rechazada]) {
      expect((await cerrar(analista, id)).status).toBe(204);
      const cerrada = await detalle(analista, id);
      expect(cerrada.estado).toBe('Cerrada');
      expect(cerrada.eventos.at(-1)?.tipo).toBe('cierre');
      expect(cerrada.acciones.cerrar).toBe(false);
    }
    expect((await cerrar(analista, aprobada)).status).toBe(409);
    expect((await bitacora(carlos, { accion: 'solicitud.cierre' })).total).toBe(2);
  });

  it('CA2 y CA3: modificar exige permiso y motivo, y no toca las decisiones', async () => {
    const id = await enviada(ana, tipo);
    await decidir(luis, id, 'aprobar', 'Conforme');
    expect((await modificar(admin, id)).status).toBe(409);
    await cerrar(analista, id);
    const antes = await detalle(admin, id);

    expect((await modificar(analista, id)).status).toBe(403);
    expect((await modificar(ana, id)).status).toBe(403);
    expect((await modificar(admin, id, { motivo: '   ' })).body.campo).toBe('motivo');
    expect((await modificar(admin, id, { version: 1 })).body.codigo).toBe('CONFLICTO_VERSION');
    const igual = await modificar(admin, id, {
      asunto: antes.asunto,
      valores: antes.valores,
    });
    expect(igual.status).toBe(422);
    expect(antes.acciones.modificarCerrada).toBe(true);

    expect((await modificar(admin, id)).status).toBe(204);

    const despues = await detalle(admin, id);
    expect(despues.asunto).toBe('Compra de útiles de oficina');
    expect(despues.estado).toBe('Cerrada');
    const decisiones = (d: typeof despues) =>
      d.eventos.filter((x) => ['aprobacion', 'cierre', 'envio'].includes(x.tipo));
    expect(decisiones(despues)).toEqual(decisiones(antes));
    expect(despues.eventos.at(-1)).toMatchObject({
      tipo: 'modificacion_cerrada',
      comentario: 'Se ajustó al comprobante',
    });

    const [evento] = (await bitacora(carlos, { accion: 'solicitud.modificacion_cerrada' }))
      .elementos;
    expect(evento.detalle?.cambios).toEqual(
      expect.arrayContaining([
        { campo: 'Asunto', antes: 'Compra de útiles', despues: 'Compra de útiles de oficina' },
        { campo: 'Importe', antes: 'PEN 250.00', despues: 'PEN 260.00' },
      ]),
    );
  });

  it('aísla por empresa', async () => {
    const id = await enviada(ana, tipo);
    await decidir(luis, id, 'aprobar');
    const { version } = await detalle(admin, id);
    expect((await adminOtra.post(`/solicitudes/${id}/cerrar`, { version })).status).toBe(404);
    await cerrar(analista, id);
    const cuerpo = { version, asunto: 'x', valores: {}, motivo: 'x' };
    expect((await adminOtra.put(`/solicitudes/${id}/cerrada`, cuerpo)).status).toBe(404);
  });
});
