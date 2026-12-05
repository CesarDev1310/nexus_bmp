// HU-007 (suscripciones) y HU-080 (entrega de datos y retención).
import './entorno-pruebas';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TextWriter, Uint8ArrayReader, ZipReader } from '@zip.js/zip.js';
import { ProveedorCorreo } from '../src/modules/correo';
import { Almacen } from '../src/shared/almacen';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import type { CorreoFalso } from './soporte/falsos';
import { correosDe, ingresarConMfa } from './soporte/identidad';
import {
  adjuntar,
  aprueba,
  borrador,
  conectar,
  crearTipo,
  enviar,
  escenario,
  type Escenario,
  trabajos,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let superadmin: { id: string; correo: string; secreto: Buffer };

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  superadmin = await datos.superadmin();
});

beforeEach(async () => {
  reloj.avanzar(61);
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

/** Día de la empresa de pruebas (America/Lima) desplazado respecto de hoy. */
const dia = (desfase = 0): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(
    new Date(reloj.ahora().getTime() + desfase * 86_400_000),
  );

const eventosDe = async (empresaId: string, accion: string) =>
  (await datos.eventos(empresaId)).filter((e) => e.accion === accion);

describe('HU-007 Plan contratado y vigencia', () => {
  let cliente: Cliente;
  let empresaId: string;
  let planId: string;
  const ruta = (resto = '') => `/plataforma/empresas/${empresaId}/suscripciones${resto}`;
  const nuevoPlan = async (nombre: string): Promise<string> => {
    const creado = await cliente.post('/plataforma/planes', {
      nombre: `${nombre} ${randomUUID().slice(0, 8)}`,
      maxUsuarios: null,
      maxAlmacenamientoMb: null,
      modulos: ['configuracion', 'solicitudes'],
      activo: true,
    });
    return creado.body.id as string;
  };
  const vigente = async () =>
    (await cliente.get(ruta())).body[0] as {
      id: string;
      estado: string;
      version: number;
      fin: string;
    };

  beforeEach(async () => {
    cliente = await comoSuper();
    empresaId = await datos.empresa();
    planId = await nuevoPlan('Pro');
  });

  it('CA1 y CA2: valida las fechas y admite una sola suscripción vigente', async () => {
    const invertida = await cliente.post(ruta(), { planId, inicio: dia(), fin: dia() });
    expect([invertida.status, invertida.body.campo]).toEqual([422, 'fin']);

    const creada = await cliente.post(ruta(), { planId, inicio: dia(), fin: dia(365) });
    expect(creada.status).toBe(201);
    expect(await vigente()).toMatchObject({
      plan: expect.stringMatching(/^Pro /),
      planId,
      estado: 'Activa',
      fin: dia(365),
    });

    const segunda = await cliente.post(ruta(), { planId, inicio: dia(), fin: dia(30) });
    expect([segunda.status, segunda.body.codigo]).toEqual([409, 'YA_TIENE_SUSCRIPCION']);
    expect(await eventosDe(empresaId, 'suscripcion.creacion')).toHaveLength(1);
  });

  it('CA4: renueva y reactiva solo desde los estados de la sección 4.2', async () => {
    await cliente.post(ruta(), { planId, inicio: dia(-60), fin: dia(200) });
    let actual = await vigente();
    const accion = (nombre: string, extra: object = {}) =>
      cliente.post(ruta(`/${actual.id}/${nombre}`), { version: actual.version, ...extra });

    const activa = await accion('renovar', { fin: dia(400) });
    expect([activa.status, activa.body.codigo]).toEqual([409, 'TRANSICION_INVALIDA']);

    expect((await accion('suspender')).status).toBe(204);
    expect((await accion('renovar', { fin: dia(400) })).body.codigo).toBe('CONFLICTO_VERSION');
    actual = await vigente();
    expect(actual.estado).toBe('Suspendida');
    expect((await accion('renovar', { fin: dia(-1) })).body.campo).toBe('fin');
    expect((await accion('renovar', { fin: dia(10) })).status).toBe(204);

    actual = await vigente();
    expect(actual.estado).toBe('Por vencer');
    expect((await accion('renovar', { fin: dia(400) })).status).toBe(204);

    actual = await vigente();
    expect((await accion('cancelar')).status).toBe(204);
    actual = await vigente();
    expect(actual.estado).toBe('Cancelada');
    for (const final of ['suspender', 'cancelar']) {
      expect((await accion(final)).status).toBe(409);
    }
    expect((await accion('renovar', { fin: dia(500) })).status).toBe(409);
    expect((await accion('borrar')).status).toBe(404);

    const nueva = await cliente.post(ruta(), { planId, inicio: dia(), fin: dia(30) });
    expect(nueva.status).toBe(201);
  });

  it('CA3: al vencer avisa una vez y no suspende la empresa', async () => {
    await cliente.post(ruta(), { planId, inicio: dia(-100), fin: dia(-1) });
    expect((await vigente()).estado).toBe('Vencida');

    await trabajos(app);
    await trabajos(app);

    const avisos = (await cliente.get('/plataforma/avisos')).body as {
      empresaId: string;
      titulo: string;
      leidaEn: string | null;
    }[];
    const propios = avisos.filter((a) => a.empresaId === empresaId);
    expect(propios).toHaveLength(1);
    expect(propios[0].titulo).toContain('Suscripción vencida');
    const correos = await correosDe(app, superadmin.correo);
    expect(correos.filter((c) => c.texto.includes(empresaId))).toHaveLength(1);
    expect((await cliente.get(`/plataforma/empresas/${empresaId}`)).body.estado).toBe('Activa');

    expect((await cliente.post('/plataforma/avisos/leidos')).status).toBe(204);
    const leidos = (await cliente.get('/plataforma/avisos')).body as { leidaEn: string | null }[];
    expect(leidos.every((a) => a.leidaEn !== null)).toBe(true);
  });

  it('aísla por empresa y no admite a un administrador empresarial', async () => {
    await cliente.post(ruta(), { planId, inicio: dia(), fin: dia(365) });
    const { id, version } = await vigente();
    const otra = await datos.empresa();
    expect((await cliente.get(`/plataforma/empresas/${otra}/suscripciones`)).body).toEqual([]);
    const ajena = await cliente.post(`/plataforma/empresas/${otra}/suscripciones/${id}/cancelar`, {
      version,
    });
    expect(ajena.status).toBe(404);

    const e = await escenario(datos);
    const admin = await conectar(app, e.admin);
    for (const peticion of [
      () => admin.get(ruta()),
      () => admin.post(ruta(), { planId, inicio: dia(), fin: dia(5) }),
      () => admin.get('/plataforma/planes'),
      () => admin.get('/plataforma/consumo'),
      () => admin.get('/plataforma/avisos'),
      () => admin.get(`/plataforma/empresas/${empresaId}/paquetes`),
      () => admin.get('/plataforma/retencion'),
      () => admin.put('/plataforma/retencion', { anios: 1 }),
      () => admin.post('/plataforma/retencion/ejecutar'),
    ]) {
      expect((await peticion()).status).toBe(403);
    }
  });
});

/**
 * Ejecutan varias veces todas las tareas en segundo plano, que recorren cada empresa que dejaron
 * los archivos anteriores: con la suite completa tardan más que el plazo general.
 */
const LENTA = 120_000;

/** Empresa con una solicitud enviada, un adjunto y contacto registrado. */
async function empresaConDatos() {
  const e: Escenario = await escenario(datos);
  const contacto = `contacto.${randomUUID().slice(0, 12)}@andina.test`;
  const telefono = `+519${String(randomInt(100_000_000)).padStart(8, '0')}`;
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET correo_contacto = $1, telefono_contacto = $2, direccion = 'Av. 1'
     WHERE id = $3`,
    [contacto, telefono, e.empresaId],
  );
  const admin = await conectar(app, e.admin);
  const ana = await conectar(app, e.ana);
  const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
  const solicitudId = await borrador(ana, tipo);
  await adjuntar(ana, solicitudId);
  await trabajos(app);
  await enviar(ana, solicitudId);
  await trabajos(app);
  return { e, contacto, telefono, solicitudId, admin };
}

const pedido = (correoRemitente: string) => ({
  correoRemitente,
  solicitudRecibidaEn: new Date(reloj.ahora().getTime() - 7_200_000).toISOString(),
  llamadaConfirmadaEn: new Date(reloj.ahora().getTime() - 3_600_000).toISOString(),
});

const mensajesDeTexto = (telefono: string) =>
  app.get<CorreoFalso>(ProveedorCorreo).para(`${telefono.replace(/\D/g, '')}@sms.nexus.test`);

/** Pide un paquete, lo genera y devuelve lo que recibió el contacto. */
async function entregar(cliente: Cliente, caso: Awaited<ReturnType<typeof empresaConDatos>>) {
  const respuesta = await cliente.post(
    `/plataforma/empresas/${caso.e.empresaId}/paquetes`,
    pedido(caso.contacto),
  );
  expect(respuesta.status).toBe(201);
  await trabajos(app);
  const [correo] = (await correosDe(app, caso.contacto)).slice(-1);
  const token = /\/api\/v1\/paquetes\/([\w-]+)/.exec(correo.texto)?.[1] as string;
  const [sms] = mensajesDeTexto(caso.telefono).slice(-1);
  const clave = /datos (\S+)\./.exec(sms.texto)?.[1] as string;
  return { token, clave, correo, sms };
}

async function abrirZip(contenido: Buffer, clave: string): Promise<Map<string, string>> {
  const lector = new ZipReader(new Uint8ArrayReader(contenido), { password: clave });
  const archivos = new Map<string, string>();
  for (const entrada of await lector.getEntries()) {
    if (entrada.directory) continue;
    expect(entrada.encrypted).toBe(true);
    archivos.set(entrada.filename, await entrada.getData(new TextWriter()));
  }
  await lector.close();
  return archivos;
}

describe('HU-080 Entrega de los datos de una empresa', () => {
  it('CA2: exige el correo de contacto, la llamada y datos de contacto', async () => {
    const cliente = await comoSuper();
    const caso = await empresaConDatos();
    const ruta = `/plataforma/empresas/${caso.e.empresaId}/paquetes`;

    const otro = await cliente.post(ruta, pedido('otra.persona@andina.test'));
    expect([otro.status, otro.body.campo]).toEqual([422, 'correoRemitente']);
    const sinLlamada = await cliente.post(ruta, {
      correoRemitente: caso.contacto,
      solicitudRecibidaEn: pedido(caso.contacto).solicitudRecibidaEn,
    });
    expect([sinLlamada.status, sinLlamada.body.campo]).toEqual([422, 'llamadaConfirmadaEn']);
    const antes = await cliente.post(ruta, {
      ...pedido(caso.contacto),
      llamadaConfirmadaEn: new Date(reloj.ahora().getTime() - 90_000_000).toISOString(),
    });
    expect(antes.status).toBe(422);

    const sinContacto = await datos.empresa();
    const vacia = await cliente.post(
      `/plataforma/empresas/${sinContacto}/paquetes`,
      pedido(caso.contacto),
    );
    expect([vacia.status, vacia.body.codigo]).toEqual([409, 'SIN_CONTACTO']);

    expect((await cliente.post(ruta, pedido(caso.contacto))).status).toBe(201);
    const repetida = await cliente.post(ruta, pedido(caso.contacto));
    expect([repetida.status, repetida.body.codigo]).toEqual([409, 'PAQUETE_EN_CURSO']);
    const [evento] = await eventosDe(caso.e.empresaId, 'paquete.solicitud');
    expect(evento.usuario_id).toBe(superadmin.id);
  });

  it(
    'CA1 y CA4: paquete cifrado, enlace de 72 h y clave por mensaje de texto',
    async () => {
      const cliente = await comoSuper();
      const caso = await empresaConDatos();
      const ajeno = await empresaConDatos();
      const { token, clave, correo, sms } = await entregar(cliente, caso);

      expect(correo.texto).not.toContain(clave);
      expect(sms.texto).not.toContain(token);

      const [vista] = (await cliente.get(`/plataforma/empresas/${caso.e.empresaId}/paquetes`)).body;
      expect(vista).toMatchObject({ estado: 'Lista', correo: caso.contacto });
      expect(vista.verificadoPor).toBe('Sara Plataforma');
      const visible = JSON.stringify(vista);
      for (const secreto of [token, clave, 'paquetes/', 'claveArchivo', 'tokenHash']) {
        expect(visible).not.toContain(secreto);
      }
      // La clave no queda guardada en ninguna parte.
      const guardado = await datos.enEmpresa(
        caso.e.empresaId,
        'SELECT to_jsonb(p)::text AS fila FROM paquete_datos p',
      );
      expect(JSON.stringify(guardado)).not.toContain(clave);

      const descarga = await new Cliente(app).bajar(`/paquetes/${token}`);
      expect(descarga.status).toBe(200);
      const zip = descarga.body as Buffer;
      await expect(abrirZip(zip, 'clave-incorrecta')).rejects.toThrow();

      const archivos = await abrirZip(zip, clave);
      const nombres = [...archivos.keys()];
      expect(nombres).toEqual(
        expect.arrayContaining([
          'datos/empresa.json',
          'datos/solicitud.json',
          'datos/cuentas.json',
        ]),
      );
      expect(nombres.filter((n) => n.startsWith('archivos/'))).toHaveLength(1);
      expect(nombres).not.toContain('datos/paquete_datos.json');
      const todo = [...archivos.values()].join('\n');
      expect(todo).toContain(caso.e.ana.correo);
      expect(todo).toContain(caso.solicitudId);
      expect(todo).not.toContain(ajeno.e.empresaId);
      expect(todo).not.toContain(ajeno.e.ana.correo);
      expect(todo).not.toContain('argon2');

      for (const accion of ['paquete.generacion', 'paquete.descarga']) {
        expect(await eventosDe(caso.e.empresaId, accion)).toHaveLength(1);
      }

      reloj.avanzar(72 * 3600 + 1);
      expect((await new Cliente(app).bajar(`/paquetes/${token}`)).status).toBe(404);
      await trabajos(app);
      const tarde = await comoSuper();
      const [vencida] = (await tarde.get(`/plataforma/empresas/${caso.e.empresaId}/paquetes`)).body;
      expect(vencida.estado).toBe('Vencida');
      const [{ clave_archivo: archivo }] = await datos.enEmpresa<{ clave_archivo: string | null }>(
        caso.e.empresaId,
        'SELECT clave_archivo FROM paquete_datos',
      );
      expect(archivo).toBeNull();
    },
    LENTA,
  );

  it('CA4: cambiar el contacto se audita, anula el enlace y bloquea 72 h', async () => {
    const cliente = await comoSuper();
    const caso = await empresaConDatos();
    const { token } = await entregar(cliente, caso);
    const ruta = `/plataforma/empresas/${caso.e.empresaId}`;
    const actual = (await cliente.get(ruta)).body;

    reloj.avanzar(60);
    const cambiado = await cliente.put(ruta, {
      razonSocial: actual.razonSocial,
      nombreComercial: actual.nombreComercial,
      // El de los datos de prueba no es un RUC válido.
      identificadorTributario: `20${String(randomInt(1_000_000_000)).padStart(9, '0')}`,
      pais: actual.pais,
      direccion: actual.direccion,
      moneda: actual.moneda,
      zonaHoraria: actual.zonaHoraria,
      correoContacto: actual.correoContacto,
      telefonoContacto: '+51911111111',
      version: actual.version,
    });
    expect([cambiado.status, cambiado.body]).toEqual([204, {}]);

    expect((await new Cliente(app).bajar(`/paquetes/${token}`)).status).toBe(404);
    const bloqueado = await cliente.post(`${ruta}/paquetes`, pedido(caso.contacto));
    expect([bloqueado.status, bloqueado.body.codigo]).toEqual([409, 'CONTACTO_RECIENTE']);
    const auditados = await datos.enEmpresa<{ detalle: unknown }>(
      caso.e.empresaId,
      `SELECT c.detalle FROM auditoria_evento e
       JOIN auditoria_contexto c ON c.id = e.contexto_id WHERE e.entidad = 'empresa'`,
    );
    expect(JSON.stringify(auditados)).toContain('+51911111111');

    reloj.avanzar(72 * 3600);
    const luego = await comoSuper();
    expect((await luego.post(`${ruta}/paquetes`, pedido(caso.contacto))).status).toBe(201);
  });

  it('un enlace inventado no descarga nada', async () => {
    const inventado = await new Cliente(app).bajar('/paquetes/abcdefgh');
    expect(inventado.status).toBe(404);
  });
});

describe('HU-080 CA3 Retención', () => {
  const tablasDeEmpresa = async () =>
    (
      await datos.sinEmpresa<{ tabla: string }>(
        `SELECT table_name AS tabla FROM information_schema.columns
         WHERE table_schema = 'public' AND column_name = 'empresa_id' ORDER BY 1`,
      )
    ).map((f) => f.tabla);

  async function filas(empresaId: string): Promise<Record<string, number>> {
    const conteo: Record<string, number> = {};
    for (const tabla of await tablasDeEmpresa()) {
      const [{ n }] = await datos.enEmpresa<{ n: number }>(
        empresaId,
        `SELECT count(*)::int AS n FROM "${tabla}" WHERE empresa_id = $1`,
        [empresaId],
      );
      if (n > 0) conteo[tabla] = n;
    }
    return conteo;
  }

  const desactivar = (empresaId: string, anios: number) => {
    const desde = reloj.ahora();
    desde.setUTCFullYear(desde.getUTCFullYear() - anios);
    desde.setUTCDate(desde.getUTCDate() - 1);
    return datos.enEmpresa(
      empresaId,
      `UPDATE empresa SET estado = 'Desactivada', desactivada_en = $1 WHERE id = $2`,
      [desde, empresaId],
    );
  };

  it('es configurable, se audita y solo la cambia un Superadministrador', async () => {
    const cliente = await comoSuper();
    expect((await cliente.get('/plataforma/retencion')).body).toEqual({ anios: 5 });
    expect((await cliente.put('/plataforma/retencion', { anios: 0 })).status).toBe(422);
    expect((await cliente.put('/plataforma/retencion', { anios: 7 })).status).toBe(204);
    expect((await cliente.get('/plataforma/retencion')).body).toEqual({ anios: 7 });
    const [evento] = await datos.sinEmpresa<{ n: number }>(
      `SELECT count(*)::int AS n FROM auditoria_plataforma
       WHERE accion = 'retencion.politica' AND usuario_id = $1`,
      [superadmin.id],
    );
    expect(evento.n).toBe(1);
    await cliente.put('/plataforma/retencion', { anios: 5 });
  });

  it('la depuración cubre todas las tablas con datos de empresa', async () => {
    const [{ cuerpo }] = await datos.sinEmpresa<{ cuerpo: string }>(
      `SELECT prosrc AS cuerpo FROM pg_proc WHERE proname = 'depurar_empresa'`,
    );
    // Se conservan los identificadores y la auditoría; la IP se borra con una actualización.
    // `recurso_prueba` solo existe en las pruebas de aislamiento.
    const conservadas = ['auditoria_contexto', 'auditoria_evento', 'recurso_prueba', 'usuario'];
    const olvidadas = (await tablasDeEmpresa()).filter(
      (t) =>
        !conservadas.includes(t) &&
        !cuerpo.includes(`'${t}'`) &&
        !cuerpo.includes(`DELETE FROM ${t} `),
    );
    expect(olvidadas).toEqual([]);
  });

  it(
    'depura solo las empresas vencidas y conserva identificadores y auditoría',
    async () => {
      const cliente = await comoSuper();
      const vencida = await empresaConDatos();
      const reciente = await empresaConDatos();
      const otra = await empresaConDatos();
      await entregar(cliente, vencida);
      const antes = await filas(vencida.e.empresaId);
      for (const tabla of [
        'solicitud',
        'adjunto',
        'etapa',
        'area',
        'usuario_rol',
        'paquete_datos',
      ]) {
        expect(antes[tabla]).toBeGreaterThan(0);
      }
      const [{ archivo }] = await datos.enEmpresa<{ archivo: string }>(
        vencida.e.empresaId,
        'SELECT clave AS archivo FROM adjunto LIMIT 1',
      );
      const intactas = await filas(reciente.e.empresaId);
      const activas = await filas(otra.e.empresaId);
      await desactivar(vencida.e.empresaId, 5);
      await desactivar(reciente.e.empresaId, 4);

      const ejecucion = await cliente.post('/plataforma/retencion/ejecutar');
      expect(ejecucion.status).toBe(200);
      expect(ejecucion.body.empresas).toBeGreaterThanOrEqual(1);

      const despues = await filas(vencida.e.empresaId);
      expect(Object.keys(despues).sort()).toEqual([
        'auditoria_contexto',
        'auditoria_evento',
        'usuario',
      ]);
      expect(despues.usuario).toBe(antes.usuario);
      expect(despues.auditoria_evento).toBeGreaterThanOrEqual(antes.auditoria_evento);
      expect(await filas(reciente.e.empresaId)).toEqual(intactas);
      expect(await filas(otra.e.empresaId)).toEqual(activas);

      const restos = await datos.sinEmpresa<{ texto: string }>(
        `SELECT coalesce(string_agg(to_jsonb(c)::text, ' '), '') AS texto
       FROM identidad.cuenta c WHERE empresa_id = $1`,
        [vencida.e.empresaId],
      );
      expect(restos[0].texto).not.toContain('@andina.test');
      const correos = await datos.sinEmpresa<{ texto: string }>(
        `SELECT coalesce(string_agg(to_jsonb(c)::text, ' '), '') AS texto
       FROM cola.correo c WHERE empresa_id = $1`,
        [vencida.e.empresaId],
      );
      expect(correos[0].texto).not.toContain('@andina.test');
      const personales = await datos.enEmpresa<{ nombres: string }>(
        vencida.e.empresaId,
        'SELECT DISTINCT nombres FROM usuario',
      );
      expect(personales).toEqual([{ nombres: 'Usuario' }]);
      const [{ n }] = await datos.enEmpresa<{ n: number }>(
        vencida.e.empresaId,
        // El único contexto con datos es el de la propia depuración, de quien la ejecutó.
        `SELECT count(*)::int AS n FROM auditoria_contexto c
       JOIN auditoria_evento e ON e.contexto_id = c.id
       WHERE (c.ip IS NOT NULL OR c.detalle IS NOT NULL) AND e.accion <> 'retencion.depuracion'`,
      );
      expect(n).toBe(0);
      await expect(app.get(Almacen, { strict: false }).leer(archivo)).rejects.toThrow();

      expect(await eventosDe(vencida.e.empresaId, 'retencion.depuracion')).toHaveLength(1);
      const detalle = await cliente.get(`/plataforma/empresas/${vencida.e.empresaId}`);
      expect(detalle.status).toBe(200);
      const reactivar = await cliente.post(`/plataforma/empresas/${vencida.e.empresaId}/estado`, {
        estado: 'Activa',
        motivo: 'Regresa',
      });
      expect([reactivar.status, reactivar.body.codigo]).toEqual([409, 'EMPRESA_DEPURADA']);

      const repetida = await cliente.post('/plataforma/retencion/ejecutar');
      expect(repetida.body).toEqual({ empresas: 0 });
    },
    LENTA,
  );
});
