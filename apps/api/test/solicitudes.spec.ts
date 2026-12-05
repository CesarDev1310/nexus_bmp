// HU-017, HU-019, HU-013, HU-034, HU-087 y HU-018: tipos, flujos, adjuntos y envío.
import './entorno-pruebas';
import { createConnection } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Antivirus, AntivirusSimulado, type Veredicto } from '../src/shared/antivirus';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { CLAVE, Datos, type UsuarioPrueba } from './soporte/datos';
import {
  adjuntar,
  aprueba,
  borrador,
  CAMPOS,
  conectar,
  crearTipo,
  decidir,
  detalle,
  docx,
  enviada,
  enviar,
  escenario,
  ids,
  type Escenario,
  INFECTADO,
  jefeDelArea,
  jefeSuperior,
  PDF,
  persona,
  trabajos,
  ubicar,
} from './soporte/solicitudes';

/** Antimalware que puede "detenerse". */
class AntivirusIntermitente extends Antivirus {
  caido = false;
  private readonly real = new AntivirusSimulado();

  analizar(contenido: Buffer): Promise<Veredicto> {
    return this.caido
      ? Promise.reject(new Error('antimalware detenido'))
      : this.real.analizar(contenido);
  }
}

const reloj = new RelojFalso();
const antivirus = new AntivirusIntermitente();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj, [], (c) => c.overrideProvider(Antivirus).useValue(antivirus));
  datos = await Datos.abrir();
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

beforeEach(async () => {
  reloj.avanzar(61);
  antivirus.caido = false;
  e = await escenario(datos);
  admin = await conectar(app, e.admin);
  ana = await conectar(app, e.ana);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const correosEncolados = (usuario: UsuarioPrueba) =>
  datos.sinEmpresa<{ asunto: string; cuerpo: string }>(
    'SELECT asunto, cuerpo FROM cola.correo WHERE destinatario = $1 ORDER BY creado_en',
    [usuario.correo],
  );

const aprobadores = async (cliente: Cliente, id: string): Promise<string[]> =>
  (await detalle(cliente, id)).etapa?.aprobadores.map((a) => a.id) ?? [];

describe('HU-017 Tipos de solicitud y formularios', () => {
  const todos = [
    { id: 'c1', etiqueta: 'Texto', tipo: 'texto', obligatorio: false },
    { id: 'c2', etiqueta: 'Texto largo', tipo: 'texto_largo', obligatorio: false },
    { id: 'c3', etiqueta: 'Número', tipo: 'numero', obligatorio: false, minimo: 1, maximo: 10 },
    { id: 'c4', etiqueta: 'Importe', tipo: 'importe', obligatorio: false },
    { id: 'c5', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: false, minimo: '2026-01-01' },
    { id: 'c6', etiqueta: 'Lista', tipo: 'lista', obligatorio: false, opciones: ['A', 'B'] },
    { id: 'c7', etiqueta: 'Casilla', tipo: 'casilla', obligatorio: false },
  ];

  it('TC-097 crea un tipo con un campo de cada clase y un adjunto obligatorio', async () => {
    const id = await crearTipo(admin, {
      nombre: 'Requerimiento administrativo',
      campos: todos,
      adjuntos: [{ id: 'sustento', nombre: 'Sustento', obligatorio: true }],
    });
    const { body } = await admin.get(`/tipos-solicitud/${id}`);
    expect(body).toMatchObject({ versionFormulario: 1, conFlujo: false, activo: true });
    expect((body.campos as unknown[]).length).toBe(7);

    // Quien no configura solo ve el tipo activo, sin el flujo.
    const visto = await ana.get('/tipos-solicitud');
    expect(visto.body.elementos[0]).toMatchObject({ id, etapas: null });
    expect((await ana.post('/tipos-solicitud', {})).status).toBe(403);
  });

  it('TC-098 admite 50 campos y rechaza el 51', async () => {
    const campos = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `c${i}`,
        etiqueta: `C${i}`,
        tipo: 'texto',
        obligatorio: false,
      }));
    const crear = (n: number) =>
      admin.post('/tipos-solicitud', {
        nombre: `De ${n} campos`,
        activo: true,
        campos: campos(n),
        adjuntos: [],
      });
    expect((await crear(50)).status).toBe(201);
    expect((await crear(51)).status).toBe(422);
  });

  it('TC-099 no admite dos importes principales', async () => {
    const respuesta = await admin.post('/tipos-solicitud', {
      nombre: 'Doble principal',
      activo: true,
      campos: [...CAMPOS, { ...CAMPOS[0], id: 'otro', etiqueta: 'Importe adicional' }],
      adjuntos: [],
    });
    expect(respuesta.status).toBe(422);
  });

  it('TC-100 exige tipo de cambio en otra moneda', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    for (const [tipoCambio, estado] of [
      ['', 422],
      ['0', 422],
      ['-1', 422],
      ['3.75', 200],
    ] as const) {
      const id = await borrador(ana, tipo, {
        monto: { monto: '100.00', moneda: 'USD', tipoCambio },
      });
      const respuesta = await ana.post(`/solicitudes/${id}/enviar`, { version: 1 });
      expect([tipoCambio, respuesta.status]).toEqual([tipoCambio, estado]);
    }
  });

  it('TC-101 conserva la versión de lo enviado y deja de admitir si se desactiva', async () => {
    const tipo = await crearTipo(admin, { nombre: 'Versionado', etapas: [jefeDelArea] });
    const anterior = await enviada(ana, tipo);

    const nuevo = { id: 'proyecto', etiqueta: 'Proyecto', tipo: 'texto', obligatorio: false };
    const { body } = await admin.get(`/tipos-solicitud/${tipo}`);
    const edicion = {
      version: body.version as number,
      nombre: 'Versionado',
      activo: true,
      campos: [...CAMPOS, nuevo],
      adjuntos: [],
    };
    expect((await admin.put(`/tipos-solicitud/${tipo}`, edicion)).status).toBe(204);
    // Una edición con la versión anterior ya no vale (TC-170).
    expect((await admin.put(`/tipos-solicitud/${tipo}`, edicion)).status).toBe(409);

    const campos = (await detalle(ana, anterior)).formulario.campos.map((c) => c.id);
    expect(campos).toEqual(['monto', 'detalle']);
    const nueva = await borrador(ana, tipo);
    expect((await detalle(ana, nueva)).formulario.campos.map((c) => c.id)).toContain('proyecto');

    await admin.put(`/tipos-solicitud/${tipo}`, {
      ...edicion,
      version: edicion.version + 1,
      activo: false,
    });
    expect((await ana.post('/solicitudes', { tipoId: tipo })).status).toBe(409);
    expect((await detalle(ana, anterior)).estado).toBe('En revisión');
  });

  it('TC-102 valida el mínimo y el máximo', async () => {
    const tipo = await crearTipo(admin, { campos: todos, adjuntos: [], etapas: [jefeDelArea] });
    for (const [numero, estado] of [
      [0, 422],
      [1, 200],
      [10, 200],
      [11, 422],
    ]) {
      const id = await borrador(ana, tipo, { c3: numero });
      const respuesta = await ana.post(`/solicitudes/${id}/enviar`, { version: 1 });
      expect([numero, respuesta.status]).toEqual([numero, estado]);
    }
  });
});

describe('HU-019 Flujos de aprobación', () => {
  it('TC-103 acepta de 1 a 5 etapas (HU-060 amplía las 2 de R1)', async () => {
    const tipo = await crearTipo(admin);
    let version = 1;
    for (const [etapas, estado] of [
      [0, 422],
      [1, 204],
      [2, 204],
      [5, 204],
      [6, 422],
    ]) {
      const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
        version,
        etapas: Array.from({ length: etapas }, () => aprueba(e.luis)),
      });
      expect([etapas, respuesta.status]).toEqual([etapas, estado]);
      if (estado === 204) version += 1;
    }
  });

  it('TC-104 no activa un flujo con aprobadores que no pueden decidir', async () => {
    const tipo = await crearTipo(admin);
    const inactivo = await datos.usuario(e.empresaId, 'Inactivo');
    const gerente = await datos.rolId(e.empresaId, 'gerente');
    const colaborador = await datos.rolId(e.empresaId, 'colaborador');
    for (const etapa of [
      aprueba(inactivo),
      aprueba(e.carlos),
      { tipo: 'rol', rolId: gerente, ambito: 'empresa' },
      // Un rol sin permiso de aprobar.
      { tipo: 'rol', rolId: colaborador, ambito: 'empresa' },
    ]) {
      const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
        version: 1,
        etapas: [etapa],
      });
      expect(respuesta.status).toBe(422);
    }
  });

  it('TC-105 limita el rol al área del solicitante', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    await datos.asignarRol(e.jorge, 'jefe_area');
    const rolId = await datos.rolId(e.empresaId, 'jefe_area');
    const tipo = await crearTipo(admin, { etapas: [{ tipo: 'rol', rolId, ambito: 'area' }] });
    const id = await enviada(ana, tipo);
    expect(await aprobadores(ana, id)).toEqual([e.luis.id]);
  });

  it('TC-106 la solicitud abierta sigue con su versión de flujo', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const abierta = await enviada(ana, tipo);
    const { body } = await admin.get(`/tipos-solicitud/${tipo}`);
    await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
      version: body.version as number,
      etapas: [aprueba(e.luis), aprueba(e.maria)],
    });
    expect((await detalle(ana, abierta)).etapa?.total).toBe(1);
    expect((await detalle(ana, await enviada(ana, tipo))).etapa?.total).toBe(2);
  });

  it('TC-107 sin flujo activo no se envía', async () => {
    const tipo = await crearTipo(admin, { nombre: 'Permiso' });
    const id = await borrador(ana, tipo);
    const respuesta = await ana.post(`/solicitudes/${id}/enviar`, { version: 1 });
    expect([respuesta.status, respuesta.body.campo]).toEqual([422, 'flujo']);
    expect((await detalle(ana, id)).estado).toBe('Borrador');
  });
});

describe('HU-013 Resolución de aprobadores', () => {
  it('TC-108 recorre la tabla de escalamiento', async () => {
    const delArea = await crearTipo(admin, { etapas: [jefeDelArea] });
    const superior = await crearTipo(admin, { etapas: [jefeSuperior] });
    expect(await aprobadores(ana, await enviada(ana, delArea))).toEqual([e.luis.id]);
    expect(await aprobadores(ana, await enviada(ana, superior))).toEqual([e.maria.id]);

    // El área sin jefe escala al jefe superior.
    await ubicar(datos, e.ana, e.areas.logistica);
    expect(await aprobadores(ana, await enviada(ana, delArea))).toEqual([e.luis.id]);

    // Quien solicita es el jefe: pasa al superior.
    const luis = await conectar(app, e.luis);
    expect(await aprobadores(luis, await enviada(luis, delArea))).toEqual([e.maria.id]);

    // Sin jefes por encima: respaldo.
    const maria = await conectar(app, e.maria);
    expect(await aprobadores(maria, await enviada(maria, delArea))).toEqual([e.pedro.id]);

    // Tampoco respaldo: sin aprobador, y se avisa al administrador.
    await datos.enEmpresa(e.empresaId, 'UPDATE empresa SET aprobador_respaldo_id = NULL');
    const huerfana = await enviada(maria, delArea);
    expect((await detalle(maria, huerfana)).etapa?.sinAprobador).toBe(true);
    const avisos = await correosEncolados(e.admin);
    expect(avisos.some((c) => c.asunto.includes('sin aprobador'))).toBe(true);
    // Aparece en la bandeja del administrador (HU-058 CA4).
    const bandeja = await admin.get('/solicitudes?bandeja=sin_aprobador');
    expect(ids(bandeja.body)).toEqual([huerfana]);
    expect((await ana.get('/solicitudes?bandeja=sin_aprobador')).status).toBe(403);
  });

  it('TC-108 una persona no decide dos etapas seguidas', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis), jefeDelArea] });
    const id = await enviada(ana, tipo);
    const luis = await conectar(app, e.luis);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    expect(await aprobadores(ana, id)).toEqual([e.maria.id]);
  });

  it('TC-109 el respaldo no aprueba su propia solicitud', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const pedro = await conectar(app, e.pedro);
    const id = await enviada(pedro, tipo);
    expect((await detalle(pedro, id)).etapa?.sinAprobador).toBe(true);
  });

  it('TC-110 el bloqueo temporal no reasigna y el manual sí', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const id = await enviada(ana, tipo);
    const intruso = new Cliente(app);
    for (let i = 0; i < 5; i += 1) await intruso.login(e.luis.correo, `${CLAVE}x`);
    expect((await intruso.login(e.luis.correo)).status).not.toBe(200);
    expect(await aprobadores(ana, id)).toEqual([e.luis.id]);

    const bloqueo = await admin.post(`/usuarios/${e.luis.id}/bloquear`, {
      urgente: true,
      motivo: 'Incidente',
    });
    expect(bloqueo.status).toBe(204);
    expect(await aprobadores(ana, id)).toEqual([e.maria.id]);
  });

  it('TC-111 al desactivar pasa al superior sin reiniciar el plazo', async () => {
    const tipo = await crearTipo(admin, { etapas: [{ ...jefeDelArea, plazoHoras: 24 }] });
    const id = await enviada(ana, tipo);
    const antes = (await detalle(ana, id)).etapa;
    reloj.avanzar(10 * 3600);
    admin = await conectar(app, e.admin);
    ana = await conectar(app, e.ana);
    await admin.post(`/usuarios/${e.luis.id}/desactivar`, { urgente: true, motivo: 'Cese' });

    const despues = (await detalle(ana, id)).etapa;
    expect(despues?.aprobadores.map((a) => a.id)).toEqual([e.maria.id]);
    expect(despues?.venceEn).toBe(antes?.venceEn);
    expect((await correosEncolados(e.maria)).length).toBe(1);
    const evento = (await detalle(ana, id)).eventos.find((x) => x.tipo === 'aprobadores');
    expect([evento?.de.map((p) => p.id), evento?.a.map((p) => p.id)]).toEqual([
      [e.luis.id],
      [e.maria.id],
    ]);
  });

  it('TC-112 entre un cambio de jefe y una decisión prospera lo primero', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const id = await enviada(ana, tipo);
    const luis = await conectar(app, e.luis);
    const { version } = await detalle(luis, id);

    const area = {
      nombre: 'Operaciones',
      padreId: e.areas.gerencia,
      jefeId: e.pedro.id,
      activa: true,
      version: 1,
    };
    expect((await admin.put(`/areas/${e.areas.operaciones}`, area)).status).toBeLessThan(300);
    expect(await aprobadores(ana, id)).toEqual([e.pedro.id]);

    // La decisión del jefe anterior llega después.
    expect((await luis.post(`/solicitudes/${id}/aprobar`, { version })).status).toBe(409);
    expect((await detalle(ana, id)).estado).toBe('En revisión');
  });

  it('TC-105 un cambio de roles o de respaldo vuelve a resolver las etapas', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    const rolId = await datos.rolId(e.empresaId, 'jefe_area');
    const tipo = await crearTipo(admin, { etapas: [{ tipo: 'rol', rolId, ambito: 'empresa' }] });
    const id = await enviada(ana, tipo);
    expect(await aprobadores(ana, id)).toEqual([e.luis.id]);

    await admin.put(`/usuarios/${e.rosa.id}/roles`, { rolIds: [rolId] });
    expect((await aprobadores(ana, id)).sort()).toEqual([e.luis.id, e.rosa.id].sort());
  });
});

describe('HU-034 Adjuntos', () => {
  let tipo: string;
  let id: string;

  beforeEach(async () => {
    tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    id = await borrador(ana, tipo);
  });

  const subir = (contenido: Buffer, nombre: string, solicitud = id) =>
    ana.adjuntar('post', `/solicitudes/${solicitud}/adjuntos`, contenido, nombre);

  const pdfDe = (bytes: number) => {
    const contenido = Buffer.alloc(bytes);
    PDF.copy(contenido);
    return contenido;
  };

  const descargar = async (cliente: Cliente, adjuntoId: string) => {
    const enlace = await cliente.post(`/adjuntos/${adjuntoId}/enlace`);
    return { enlace, ruta: (enlace.body.url as string | undefined)?.replace('/api/v1', '') };
  };

  it('TC-113 valida tamaño, extensión y contenido', async () => {
    const ejecutable = Buffer.from('MZ\u0090\u0000 programa', 'latin1');
    const casos: [Buffer, string, number][] = [
      [pdfDe(10_485_760), 'limite.pdf', 201],
      [pdfDe(10_485_761), 'excede.pdf', 422],
      [Buffer.alloc(0), 'vacio.pdf', 422],
      [ejecutable, 'factura.pdf', 422],
      [PDF, 'programa.exe', 422],
      [PDF, 'foto.png', 422],
      [docx(), 'carta.docx', 201],
      [docx({ 'word/vbaProject.bin': 'macro' }), 'macro.docx', 422],
      [docx({ 'word/embeddings/oleObject1.bin': 'ole' }), 'ole.docx', 422],
      [docx(), 'hoja.xlsx', 422],
    ];
    for (const [contenido, nombre, estado] of casos) {
      expect([nombre, (await subir(contenido, nombre)).status]).toEqual([nombre, estado]);
    }
    const rechazos = (await datos.eventos(e.empresaId, e.ana.id)).filter(
      (x) => x.accion === 'adjunto.rechazado',
    );
    expect(rechazos.length).toBeGreaterThanOrEqual(6);
  });

  it('TC-113 conserva el nombre con tildes', async () => {
    await subir(PDF, 'cotización año.pdf');
    expect((await detalle(ana, id)).adjuntos[0].nombre).toBe('cotización año.pdf');
  });

  it('TC-114 admite 10 adjuntos y rechaza el 11', async () => {
    for (let i = 1; i <= 10; i += 1) expect((await subir(PDF, `doc${i}.pdf`)).status).toBe(201);
    expect((await subir(PDF, 'doc11.pdf')).status).toBe(422);
  });

  it('TC-115 el enlace de descarga expira a los 5 minutos', async () => {
    const adjunto = await adjuntar(ana, id, PDF, 'cotización.pdf');
    await trabajos(app);
    const { ruta } = await descargar(ana, adjunto);

    // Solo sirve a quien lo pidió y con su sesión.
    expect((await new Cliente(app).get(ruta as string)).status).toBe(401);
    expect((await admin.get(ruta as string)).status).toBe(404);

    reloj.avanzar(4 * 60 + 59);
    const descarga = await ana.get(ruta as string);
    expect(descarga.status).toBe(200);
    expect(descarga.headers['content-disposition']).toContain('cotizaci%C3%B3n.pdf');
    expect(Buffer.from(descarga.body as Buffer).equals(PDF)).toBe(true);

    reloj.avanzar(2);
    expect((await ana.get(ruta as string)).status).toBe(404);
    expect((await ana.get('/descargas/sin-firma')).status).toBe(404);
    const auditados = await datos.eventos(e.empresaId, e.ana.id);
    expect(auditados.some((x) => x.accion === 'adjunto.descarga')).toBe(true);
  });

  it('TC-116 sin análisis no se descarga y lo infectado se rechaza', async () => {
    antivirus.caido = true;
    const adjunto = await adjuntar(ana, id);
    await trabajos(app);
    expect((await detalle(ana, id)).adjuntos[0].analisis).toBe('Pendiente');
    expect((await descargar(ana, adjunto)).enlace.status).toBe(409);
    const pendiente = await ana.post(`/solicitudes/${id}/enviar`, { version: 1 });
    expect([pendiente.status, pendiente.body.campo]).toEqual([422, 'adjuntos']);

    antivirus.caido = false;
    reloj.avanzar(3601);
    ana = await conectar(app, e.ana);
    await trabajos(app);
    expect((await detalle(ana, id)).adjuntos[0].analisis).toBe('Limpio');
    expect((await descargar(ana, adjunto)).enlace.status).toBe(200);

    const malo = await adjuntar(ana, id, INFECTADO, 'eicar.pdf');
    await trabajos(app);
    const visto = (await detalle(ana, id)).adjuntos.find((a) => a.id === malo);
    expect(visto?.analisis).toBe('Infectado');
    expect((await descargar(ana, malo)).enlace.status).toBe(409);
    expect((await ana.post(`/solicitudes/${id}/enviar`, { version: 1 })).status).toBe(422);
    await ana.delete(`/solicitudes/${id}/adjuntos/${malo}`);
    expect((await ana.post(`/solicitudes/${id}/enviar`, { version: 1 })).status).toBe(200);
  });

  it('TC-117 se modifica en Borrador y Observada, no en revisión', async () => {
    const primero = await adjuntar(ana, id);
    expect((await ana.delete(`/solicitudes/${id}/adjuntos/${primero}`)).status).toBe(204);
    expect((await detalle(ana, id)).adjuntos).toEqual([]);

    const enviado = await adjuntar(ana, id);
    await trabajos(app);
    await enviar(ana, id);
    expect((await ana.delete(`/solicitudes/${id}/adjuntos/${enviado}`)).status).toBe(409);
    expect((await subir(PDF, 'otro.pdf')).status).toBe(409);

    const luis = await conectar(app, e.luis);
    await decidir(luis, id, 'observar', 'Falta la cotización firmada');
    expect((await ana.delete(`/solicitudes/${id}/adjuntos/${enviado}`)).status).toBe(204);
    // La versión enviada se conserva en el historial.
    const [conservado] = (await detalle(ana, id)).adjuntos;
    expect([conservado.id, conservado.retiradoEn !== null]).toEqual([enviado, true]);
  });

  it('TC-118 una carga interrumpida no deja registros', async () => {
    const servidor = app.getHttpServer();
    await new Promise<void>((resolver) => servidor.listen(0, resolver));
    const { port } = servidor.address() as AddressInfo;
    const cookies = Object.entries(ana.cookies)
      .map(([n, v]) => `${n}=${v}`)
      .join('; ');
    await new Promise<void>((resolver) => {
      const conexion = createConnection(port, '127.0.0.1', () => {
        const cabecera =
          '--limite\r\nContent-Disposition: form-data; name="archivo"; filename="a.pdf"\r\n' +
          'Content-Type: application/pdf\r\n\r\n%PDF-1.4\n';
        conexion.write(
          `POST /api/v1/solicitudes/${id}/adjuntos HTTP/1.1\r\nHost: localhost\r\n` +
            `Cookie: ${cookies}\r\nX-Nexus-CSRF: 1\r\nContent-Length: 8000000\r\n` +
            `Content-Type: multipart/form-data; boundary=limite\r\n\r\n${cabecera}`,
        );
        conexion.write(Buffer.alloc(100_000), () => {
          conexion.destroy();
          setTimeout(resolver, 300);
        });
      });
    });
    await new Promise<void>((resolver) => servidor.close(() => resolver()));
    expect(await datos.enEmpresa(e.empresaId, 'SELECT id FROM adjunto')).toEqual([]);
  });

  it('TC-119 el adjunto hereda los permisos de la solicitud', async () => {
    const adjunto = await adjuntar(ana, id);
    await trabajos(app);
    await enviar(ana, id);
    const rosa = await conectar(app, e.rosa);
    expect((await descargar(rosa, adjunto)).enlace.status).toBe(404);
    const denegados = (await datos.eventos(e.empresaId, e.rosa.id)).filter(
      (x) => x.resultado === 'denegado',
    );
    expect(denegados.length).toBeGreaterThan(0);
  });
});

describe('HU-087 Adjuntos sensibles', () => {
  const pedir = async (usuario: UsuarioPrueba, adjuntoId: string) =>
    (await (await conectar(app, usuario)).post(`/adjuntos/${adjuntoId}/enlace`)).status;

  const sensible = (cliente: Cliente, adjuntoId: string, valor: boolean, motivo?: string) =>
    cliente.put(`/adjuntos/${adjuntoId}/sensible`, { sensible: valor, motivo });

  it('TC-120 recorre la tabla de acceso', async () => {
    await datos.asignarRol(e.maria, 'gerente');
    const analista = await persona(datos, e.empresaId, 'Nadia', ['analista']);
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis), aprueba(e.pedro)] });
    const id = await borrador(ana, tipo);
    const adjunto = await adjuntar(ana, id, PDF, 'sustento.pdf', { sensible: 'true' });
    await trabajos(app);
    await enviar(ana, id);

    // Autor, aprobador asignado y administrador (documentos.sensibles).
    for (const usuario of [e.ana, e.luis, e.admin]) {
      expect(await pedir(usuario, adjunto)).toBe(200);
    }
    // Ven la solicitud, pero no el documento sensible.
    for (const usuario of [e.maria, analista, e.carlos, e.pedro, e.rosa]) {
      expect(await pedir(usuario, adjunto)).toBe(404);
    }
    const gerente = await conectar(app, e.maria);
    expect((await detalle(gerente, id)).adjuntos).toEqual([]);

    // Quien ya decidió conserva lo que vio.
    const luis = await conectar(app, e.luis);
    await decidir(luis, id, 'aprobar');
    expect(await pedir(e.luis, adjunto)).toBe(200);
    expect(await pedir(e.pedro, adjunto)).toBe(200);
    const denegados = (await datos.eventos(e.empresaId, e.rosa.id)).filter(
      (x) => x.resultado === 'denegado',
    );
    expect(denegados.length).toBeGreaterThan(0);
  });

  it('TC-121 tras el envío solo el administrador quita la marca, con motivo', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const id = await borrador(ana, tipo);
    const adjunto = await adjuntar(ana, id, PDF, 'sustento.pdf', { sensible: 'true' });
    await trabajos(app);
    await enviar(ana, id);

    expect((await sensible(ana, adjunto, false, 'Ya no')).status).toBe(403);
    expect((await sensible(admin, adjunto, false)).status).toBe(422);
    expect((await sensible(admin, adjunto, false, 'Clasificación errónea')).status).toBe(204);
    const evento = (await datos.eventos(e.empresaId, e.admin.id)).find(
      (x) => x.accion === 'adjunto.sensible',
    );
    expect(evento).toBeDefined();
  });

  it('TC-122 quien decidió ve solo la versión que decidió', async () => {
    // Pedro decide como usuario designado y no tiene alcance sobre la solicitud.
    await ubicar(datos, e.pedro, e.areas.finanzas);
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.pedro)] });
    const id = await borrador(ana, tipo);
    const v1 = await adjuntar(ana, id, PDF, 'sustento.pdf');
    await trabajos(app);
    await enviar(ana, id);
    let pedro = await conectar(app, e.pedro);
    await decidir(pedro, id, 'observar', 'La cotización no es legible');

    await ana.delete(`/solicitudes/${id}/adjuntos/${v1}`);
    const v2 = await adjuntar(ana, id, PDF, 'sustento.pdf');
    await trabajos(app);
    const { version } = await detalle(ana, id);
    expect((await ana.post(`/solicitudes/${id}/reenviar`, { version })).status).toBe(204);
    const reasignada = await admin.post(`/solicitudes/${id}/reasignar`, {
      version: (await detalle(admin, id)).version,
      aprobadorId: e.maria.id,
      motivo: 'Cambio de responsable',
    });
    expect(reasignada.status).toBe(204);

    pedro = await conectar(app, e.pedro);
    expect((await pedro.post(`/adjuntos/${v1}/enlace`)).status).toBe(200);
    expect((await pedro.post(`/adjuntos/${v2}/enlace`)).status).toBe(404);
    const visto = await detalle(pedro, id);
    expect([visto.soloLectura, visto.estado]).toEqual([true, 'Observada']);
    expect(visto.adjuntos.map((a) => a.id)).toEqual([v1]);
    expect(Object.values(visto.acciones).some(Boolean)).toBe(false);

    await ubicar(datos, e.pedro, e.areas.logistica);
    expect((await pedro.post(`/adjuntos/${v1}/enlace`)).status).toBe(200);
    await admin.post(`/usuarios/${e.pedro.id}/desactivar`, { urgente: true, motivo: 'Cese' });
    expect((await pedro.post(`/adjuntos/${v1}/enlace`)).status).toBe(401);
  });

  it('TC-123 solo el autor o el administrador marcan', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const id = await borrador(ana, tipo);
    const adjunto = await adjuntar(ana, id);
    await trabajos(app);
    expect((await sensible(ana, adjunto, true)).status).toBe(204);
    // El borrador es solo de su autora.
    expect((await sensible(admin, adjunto, false)).status).toBe(404);
    await sensible(ana, adjunto, false);
    await enviar(ana, id);
    expect((await sensible(admin, adjunto, true)).status).toBe(204);
    const luis = await conectar(app, e.luis);
    expect((await sensible(luis, adjunto, false, 'No es sensible')).status).toBe(403);
  });
});

describe('HU-018 Borrador y envío', () => {
  let tipo: string;

  beforeEach(async () => {
    tipo = await crearTipo(admin, {
      adjuntos: [{ id: 'sustento', nombre: 'Sustento', obligatorio: true }],
      etapas: [jefeDelArea],
    });
  });

  const conSustento = async (cliente: Cliente, id: string) => {
    await adjuntar(cliente, id, PDF, 'sustento.pdf', { requisito: 'sustento' });
    await trabajos(app);
  };

  it('TC-124 guarda incompleto y el borrador es solo del autor', async () => {
    const id = await borrador(ana, tipo, {});
    expect((await admin.get(`/solicitudes/${id}`)).status).toBe(404);
    expect((await admin.get('/solicitudes')).body.total).toBe(0);
    expect((await ana.get('/solicitudes')).body.total).toBe(1);
    expect((await detalle(ana, id)).codigo).toBeNull();
  });

  it('TC-125 valida campos y adjuntos al enviar', async () => {
    const intentar = async (id: string) => {
      const { version } = await detalle(ana, id);
      const respuesta = await ana.post(`/solicitudes/${id}/enviar`, { version });
      expect(respuesta.status).toBe(422);
      expect((await detalle(ana, id)).estado).toBe('Borrador');
      return respuesta.body.campo as string;
    };
    const sinImporte = await borrador(ana, tipo, {});
    expect(await intentar(sinImporte)).toBe('monto');
    expect(await intentar(await borrador(ana, tipo))).toBe('adjuntos');
    const enAnalisis = await borrador(ana, tipo);
    await adjuntar(ana, enAnalisis, PDF, 'sustento.pdf', { requisito: 'sustento' });
    expect(await intentar(enAnalisis)).toBe('adjuntos');
    expect(await intentar(await borrador(ana, tipo, { monto: { monto: '1' } }, '   '))).toBe(
      'asunto',
    );
  });

  it('TC-126 envía y conserva el área del momento', async () => {
    const id = await borrador(ana, tipo);
    await conSustento(ana, id);
    expect(await enviar(ana, id)).toBe('SOL-2026-000001');
    await ubicar(datos, e.ana, e.areas.finanzas);
    const visto = await detalle(ana, id);
    expect([visto.estado, visto.area?.nombre]).toEqual(['En revisión', 'Operaciones']);
    expect(visto.valores).toEqual({
      monto: { monto: '250.00', moneda: 'PEN', tipoCambio: null },
    });
  });

  it('TC-127 un doble envío con la misma clave no duplica', async () => {
    const id = await borrador(ana, tipo);
    await conSustento(ana, id);
    const otra = await borrador(ana, tipo);
    await conSustento(ana, otra);
    const enviarCon = (solicitud: string) =>
      ana.con('Idempotency-Key', '7f3a-0001').post(`/solicitudes/${solicitud}/enviar`, {
        version: 1,
      });

    const [primera, segunda] = await Promise.all([enviarCon(id), enviarCon(id)]);
    expect([primera.status, segunda.status]).toEqual([200, 200]);
    expect(segunda.body).toEqual(primera.body);
    expect((await enviarCon(otra)).status).toBe(422);
    expect((await correosEncolados(e.luis)).length).toBe(1);
    const [{ total }] = await datos.enEmpresa<{ total: string }>(
      e.empresaId,
      'SELECT count(*) AS total FROM solicitud WHERE codigo IS NOT NULL',
    );
    expect(total).toBe('1');
  });

  it('TC-127 repetir la creación no duplica el borrador', async () => {
    const cliente = ana.con('Idempotency-Key', 'crear-1');
    const cuerpo = { tipoId: tipo, asunto: 'Viáticos' };
    const primera = await cliente.post('/solicitudes', cuerpo);
    const segunda = await cliente.post('/solicitudes', cuerpo);
    expect(segunda.body).toEqual(primera.body);
    expect((await ana.get('/solicitudes')).body.total).toBe(1);
  });

  it('TC-129 reutilizar un prefijo no repite códigos', async () => {
    const codigos: string[] = [];
    for (const prefijo of ['SOL', 'REQ', 'SOL']) {
      await datos.enEmpresa(e.empresaId, 'UPDATE empresa SET prefijo_solicitud = $1', [prefijo]);
      const id = await borrador(ana, tipo);
      await conSustento(ana, id);
      codigos.push(await enviar(ana, id));
    }
    expect(codigos).toEqual(['SOL-2026-000001', 'REQ-2026-000002', 'SOL-2026-000003']);
  });

  it('TC-130 el autoguardado actualiza el mismo borrador', async () => {
    const id = await borrador(ana, tipo, {}, 'Viát');
    let version = 1;
    for (const asunto of ['Viáti', 'Viáticos']) {
      reloj.avanzar(60);
      const guardado = await ana.put(`/solicitudes/${id}`, { version, asunto, valores: {} });
      version = guardado.body.version as number;
    }
    const lista = await ana.get('/solicitudes');
    expect(lista.body.total).toBe(1);
    expect(lista.body.elementos[0]).toMatchObject({ asunto: 'Viáticos', estado: 'Borrador' });
    const atrasado = await ana.put(`/solicitudes/${id}`, {
      version: 1,
      asunto: 'x',
      valores: {},
    });
    expect(atrasado.status).toBe(409);
  });

  it('TC-131 recupera lo autoguardado tras vencer la sesión', async () => {
    const id = await borrador(ana, tipo, {}, 'Viáticos');
    reloj.avanzar(30 * 60);
    expect((await ana.get(`/solicitudes/${id}`)).status).toBe(401);
    const otra = await conectar(app, e.ana);
    expect((await detalle(otra, id)).asunto).toBe('Viáticos');
  });

  it('TC-128 el correlativo reinicia según la zona horaria de la empresa', async () => {
    // 31/12/2026 23:59:59 en Lima.
    const limite = new Date('2027-01-01T04:59:59.000Z');
    reloj.avanzar((limite.getTime() - reloj.ahora().getTime()) / 1000);
    ana = await conectar(app, e.ana);
    const primera = await borrador(ana, tipo);
    await conSustento(ana, primera);
    const segunda = await borrador(ana, tipo);
    await conSustento(ana, segunda);

    expect(await enviar(ana, primera)).toBe('SOL-2026-000001');
    reloj.avanzar(1);
    expect(await enviar(ana, segunda)).toBe('SOL-2027-000001');
  });
});
