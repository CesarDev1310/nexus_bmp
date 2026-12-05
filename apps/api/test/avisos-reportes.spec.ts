// HU-022, HU-040, HU-041, HU-014, HU-042 y controles transversales.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { strFromU8, unzipSync } from 'fflate';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos, type UsuarioPrueba } from './soporte/datos';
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
  jefeDelArea,
  persona,
  trabajos,
} from './soporte/solicitudes';

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
  e = await escenario(datos);
  admin = await conectar(app, e.admin);
  ana = await conectar(app, e.ana);
  luis = await conectar(app, e.luis);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const correos = (usuario: UsuarioPrueba) =>
  datos.sinEmpresa<{ asunto: string; cuerpo: string }>(
    `SELECT asunto, cuerpo FROM cola.correo WHERE destinatario = $1 ORDER BY creado_en`,
    [usuario.correo],
  );

const asuntos = async (usuario: UsuarioPrueba) => (await correos(usuario)).map((c) => c.asunto);

interface Aviso {
  id: string;
  tipo: string;
  solicitudId: string;
}

const avisos = async (cliente: Cliente) =>
  (await cliente.get('/notificaciones')).body.elementos as Aviso[];

const tipos = async (cliente: Cliente) => (await avisos(cliente)).map((a) => a.tipo);

describe('HU-022 Plazos', () => {
  const conPlazo = async (plazoHoras?: number) => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, plazoHoras)] });
    return enviada(ana, tipo);
  };

  it('TC-149 admite plazos de 1 a 720 horas o ninguno', async () => {
    const tipo = await crearTipo(admin);
    let version = 1;
    for (const [plazoHoras, estado] of [
      [0, 422],
      [1, 204],
      [720, 204],
      [721, 422],
      [null, 204],
    ] as const) {
      const respuesta = await admin.put(`/tipos-solicitud/${tipo}/flujo`, {
        version,
        etapas: [{ ...aprueba(e.luis), plazoHoras }],
      });
      expect([plazoHoras, respuesta.status]).toEqual([plazoHoras, estado]);
      if (estado === 204) version += 1;
    }
  });

  it('TC-150 sin plazo nunca figura como vencida', async () => {
    const id = await conPlazo();
    reloj.avanzar(1000 * 3600);
    await trabajos(app);
    ana = await conectar(app, e.ana);
    expect((await detalle(ana, id)).etapa?.vencida).toBe(false);
    expect((await ana.get('/solicitudes?vencida=true')).body.total).toBe(0);
  });

  it('TC-151 en el instante límite todavía está en plazo', async () => {
    const id = await conPlazo(1);
    reloj.avanzar(3600);
    ana = await conectar(app, e.ana);
    expect((await detalle(ana, id)).etapa?.vencida).toBe(false);
    reloj.avanzar(1);
    expect((await detalle(ana, id)).etapa?.vencida).toBe(true);
    expect((await ana.get('/solicitudes?vencida=true')).body.total).toBe(1);
  });

  it('TC-152 avisa una sola vez y no decide', async () => {
    const id = await conPlazo(1);
    reloj.avanzar(3601);
    await trabajos(app);
    await trabajos(app);
    luis = await conectar(app, e.luis);
    const maria = await conectar(app, e.maria);
    const vencidas = async (cliente: Cliente) =>
      (await tipos(cliente)).filter((t) => t === 'vencida').length;
    // El aprobador y su superior.
    expect([await vencidas(luis), await vencidas(maria)]).toEqual([1, 1]);
    expect((await detalle(luis, id)).estado).toBe('En revisión');
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  });
});

describe('HU-040 Centro de notificaciones', () => {
  const sembrar = (usuario: UsuarioPrueba, cantidad: number) =>
    datos.enEmpresa(
      usuario.empresaId,
      `INSERT INTO notificacion (empresa_id, usuario_id, tipo, titulo, clave_evento, creada)
       SELECT $1, $2, 'por_aprobar', 'Aviso', 'siembra:' || n, $3
       FROM generate_series(1, $4::int) n`,
      [usuario.empresaId, usuario.id, reloj.ahora(), cantidad],
    );

  const total = async (cliente: Cliente) =>
    (await cliente.get('/notificaciones/no-leidas')).body.total as number;

  it('TC-156 cuenta las no leídas y las marca', async () => {
    await sembrar(e.ana, 100);
    expect(await total(ana)).toBe(100);
    const [primera] = await avisos(ana);
    expect((await ana.post(`/notificaciones/${primera.id}/leida`)).status).toBe(204);
    expect(await total(ana)).toBe(99);
    // La de otra persona no existe para quien pregunta.
    expect((await luis.post(`/notificaciones/${primera.id}/leida`)).status).toBe(404);
    expect((await ana.post('/notificaciones/leidas')).status).toBe(204);
    expect(await total(ana)).toBe(0);
  });

  it('TC-157 aparece al momento y el sondeo no alarga la sesión', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    expect(await total(luis)).toBe(0);
    await enviada(ana, tipo);
    expect(await total(luis)).toBe(1);

    for (let minuto = 0; minuto < 28; minuto += 14) {
      reloj.avanzar(14 * 60);
      expect((await luis.post('/auth/refresh')).status).toBe(204);
      expect((await luis.get('/notificaciones/no-leidas')).status).toBe(200);
    }
    reloj.avanzar(2 * 60);
    expect((await luis.get('/notificaciones/no-leidas')).status).toBe(401);
  });

  it('TC-158 al abrirla sin acceso no revela datos', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.pedro)] });
    const id = await enviada(ana, tipo);
    const pedro = await conectar(app, e.pedro);
    const [aviso] = await avisos(pedro);
    expect(aviso.solicitudId).toBe(id);

    const { version } = await detalle(admin, id);
    await admin.post(`/solicitudes/${id}/reasignar`, {
      version,
      aprobadorId: e.maria.id,
      motivo: 'Cambio',
    });
    const abierto = await pedro.get(`/solicitudes/${id}`);
    expect(abierto.status).toBe(404);
    expect(JSON.stringify(abierto.body)).not.toContain('SOL-');
    expect(JSON.stringify(abierto.body)).not.toContain('útiles');
  });
});

describe('HU-041 Notificaciones por correo', () => {
  it('TC-159 cada evento llega a su destinatario con un solo correo', async () => {
    const dos = await crearTipo(admin, { etapas: [aprueba(e.luis, 1), aprueba(e.maria)] });
    const aprobada = await enviada(ana, dos);
    reloj.avanzar(3601);
    await trabajos(app);
    await trabajos(app);
    ana = await conectar(app, e.ana);
    luis = await conectar(app, e.luis);
    admin = await conectar(app, e.admin);
    let maria = await conectar(app, e.maria);
    await decidir(luis, aprobada, 'aprobar');
    await decidir(maria, aprobada, 'aprobar');

    await decidir(luis, await enviada(ana, dos), 'rechazar', 'Falta presupuesto');
    await decidir(luis, await enviada(ana, dos), 'observar', 'Falta la cotización');

    const otra = await enviada(ana, dos);
    const { version } = await detalle(admin, otra);
    await admin.post(`/solicitudes/${otra}/reasignar`, {
      version,
      aprobadorId: e.pedro.id,
      motivo: 'Vacaciones',
    });
    const actual = await detalle(admin, otra);
    await admin.post(`/solicitudes/${otra}/anular`, {
      version: actual.version,
      motivo: 'Duplicada',
    });

    await datos.enEmpresa(e.empresaId, 'UPDATE empresa SET aprobador_respaldo_id = NULL');
    maria = await conectar(app, e.maria);
    await enviada(maria, await crearTipo(admin, { etapas: [jefeDelArea] }));

    const contiene = async (usuario: UsuarioPrueba, texto: string) =>
      (await asuntos(usuario)).filter((a) => a.includes(texto)).length;
    expect(await contiene(e.luis, 'por aprobar')).toBe(4);
    expect(await contiene(e.luis, 'Etapa vencida')).toBe(1);
    expect(await contiene(e.maria, 'Etapa vencida')).toBe(1);
    expect(await contiene(e.ana, 'aprobada')).toBe(1);
    expect(await contiene(e.ana, 'rechazada')).toBe(1);
    expect(await contiene(e.ana, 'observada')).toBe(1);
    expect(await contiene(e.ana, 'anulada')).toBe(1);
    expect(await contiene(e.pedro, 'Se le asignó')).toBe(1);
    expect(await contiene(e.admin, 'sin aprobador')).toBe(1);
    const todos = await datos.sinEmpresa<{ n: string }>(
      `SELECT count(*) - count(DISTINCT clave_evento) AS n FROM cola.correo`,
    );
    expect(todos[0].n).toBe('0');
  });

  it('TC-160 el correo solo lleva código, tipo, estado y enlace', async () => {
    const tipo = await crearTipo(admin, { nombre: 'Compra menor', etapas: [aprueba(e.luis)] });
    const id = await enviada(ana, tipo, { monto: { monto: '12500.00' } });
    await decidir(luis, id, 'rechazar', 'Revisar proveedor');
    const { codigo } = await detalle(ana, id);
    const recibidos = await correos(e.ana);
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0].cuerpo).toBe(
      [
        `Código: ${codigo}`,
        'Tipo: Compra menor',
        'Estado: Rechazada',
        '',
        `http://localhost:4200/solicitudes/${id}`,
      ].join('\n'),
    );
    for (const { asunto, cuerpo } of [...recibidos, ...(await correos(e.luis))]) {
      expect(`${asunto}${cuerpo}`).not.toMatch(/12500|Revisar proveedor|útiles|Pérez/);
    }
  });

  it('TC-161 no envía a usuarios inactivos', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    const id = await enviada(ana, tipo);
    await admin.post(`/usuarios/${e.ana.id}/desactivar`, { urgente: true, motivo: 'Cese' });
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    expect(await correos(e.ana)).toEqual([]);
  });
});

describe('HU-014 Dashboard', () => {
  /** Solo las cifras: la hora de actualización se prueba con los filtros (HU-016). */
  const resumen = async (cliente: Cliente) => {
    const { actualizado, ...cifras } = (await cliente.get('/solicitudes/resumen')).body as Record<
      string,
      number
    >;
    expect(actualizado).toBeDefined();
    return cifras;
  };

  it('TC-162 las cifras respetan el alcance y coinciden con el listado', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 1)] });
    const lento = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    await enviada(ana, tipo);
    await enviada(ana, lento);
    await decidir(luis, await enviada(ana, lento), 'observar', 'Falta la cotización');
    for (let i = 0; i < 3; i += 1) await decidir(luis, await enviada(ana, lento), 'aprobar');
    await decidir(luis, await enviada(ana, lento), 'rechazar', 'Falta presupuesto');
    const rosa = await conectar(app, e.rosa);
    await enviada(rosa, lento);

    reloj.avanzar(3601);
    luis = await conectar(app, e.luis);
    const cifras = await resumen(luis);
    expect(cifras).toEqual({
      pendientes: 2,
      vencidas: 1,
      observadas: 1,
      aprobadas: 3,
      rechazadas: 1,
      total: 7,
      porAprobar: 3,
    });
    const total = async (filtro: string) =>
      (await luis.get(`/solicitudes?${filtro}`)).body.total as number;
    expect([
      await total(`estado=${encodeURIComponent('En revisión')}`),
      await total('vencida=true'),
      await total('estado=Observada'),
      await total('estado=Aprobada'),
      await total('estado=Rechazada'),
      await total('bandeja=por_aprobar'),
    ]).toEqual([2, 1, 1, 3, 1, 3]);
  });

  it('TC-163 sin datos muestra ceros', async () => {
    const rosa = await conectar(app, e.rosa);
    expect(Object.values(await resumen(rosa))).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('TC-164 quien tiene etapas asignadas ve "Por aprobar" sin permiso de rol', async () => {
    await enviada(ana, await crearTipo(admin, { etapas: [aprueba(e.pedro)] }));
    const pedro = await conectar(app, e.pedro);
    expect(await resumen(pedro)).toMatchObject({ porAprobar: 1, total: 0 });
  });
});

describe('Opciones de los filtros', () => {
  const nombres = (lista: unknown) => (lista as { nombre: string }[]).map((x) => x.nombre);

  it('se limitan al alcance y a la propia empresa', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    luis = await conectar(app, e.luis);
    const deJefe = (await luis.get('/solicitudes/opciones')).body;
    expect(nombres(deJefe.areas)).toEqual(['Logística', 'Operaciones']);
    expect(nombres(deJefe.solicitantes)).toEqual(['Ana Pérez', 'Luis Pérez']);

    const propias = (await ana.get('/solicitudes/opciones')).body;
    expect([propias.areas, propias.aprobadores]).toEqual([[], []]);
    expect(nombres(propias.solicitantes)).toEqual(['Ana Pérez']);

    const ajena = await escenario(datos);
    const deOtra = JSON.stringify(
      (await (await conectar(app, ajena.admin)).get('/solicitudes/opciones')).body,
    );
    for (const id of [e.ana.id, e.areas.operaciones]) expect(deOtra).not.toContain(id);
  });
});

describe('HU-042 Exportación', () => {
  const exportar = (cliente: Cliente, cuerpo: object) =>
    cliente.post('/solicitudes/exportar', cuerpo);

  /** Contenido de la primera hoja del XLSX descargado. */
  async function hoja(cliente: Cliente, criterios: object): Promise<string> {
    const respuesta = await cliente.descargar('/solicitudes/exportar', {
      ...criterios,
      formato: 'xlsx',
    });
    expect(respuesta.status).toBe(200);
    return strFromU8(unzipSync(respuesta.body as Buffer)['xl/worksheets/sheet1.xml']);
  }

  it('TC-165 exporta lo filtrado en XLSX y CSV UTF-8', async () => {
    const tipo = await crearTipo(admin, { nombre: 'Útiles', etapas: [aprueba(e.luis)] });
    const aprobada = await enviada(ana, tipo);
    await decidir(luis, aprobada, 'aprobar');
    await enviada(ana, tipo);
    // El reloj de pruebas ya avanzó semanas: el rango se calcula sobre su fecha.
    const dia = (desfase: number) =>
      new Date(reloj.ahora().getTime() + desfase * 86_400_000).toISOString().slice(0, 10);
    const filtro = {
      desde: dia(-1),
      hasta: dia(1),
      areaId: e.areas.operaciones,
      estado: 'Aprobada',
      aprobadorId: e.luis.id,
    };
    const { codigo } = await detalle(admin, aprobada);

    const enPantalla = await admin.get(`/solicitudes?${new URLSearchParams(filtro).toString()}`);
    expect(enPantalla.body.total).toBe(1);

    const csv = await exportar(admin, { ...filtro, formato: 'csv' });
    expect(csv.headers['content-type']).toContain('text/csv');
    const lineas = csv.text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(lineas[0].startsWith('Código,Tipo,Asunto,Estado,Solicitante,Área')).toBe(true);
    expect(lineas).toHaveLength(2);
    expect(lineas[1]).toContain(`${codigo},Útiles,Compra de útiles,Aprobada,Ana Pérez`);

    const xml = await hoja(admin, filtro);
    expect(xml.match(/<row>/g)).toHaveLength(2);
    expect(xml).toContain('Compra de útiles');
  });

  it('TC-166 sin resultados genera solo los encabezados', async () => {
    const respuesta = await exportar(admin, {
      formato: 'csv',
      desde: '2020-01-01',
      hasta: '2020-01-31',
    });
    expect(respuesta.text.trim().split('\r\n')).toHaveLength(1);
  });

  it('TC-036 hasta 5000 filas responde el archivo; 5001 va en segundo plano', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const sembrar = (desde: number, hasta: number) =>
      datos.enEmpresa(
        e.empresaId,
        `INSERT INTO solicitud (empresa_id, codigo, tipo_id, solicitante_id, estado, asunto,
           fecha_creacion, fecha_actualizacion)
         SELECT $1, 'COR-' || n, $2, $3, 'Aprobada', 'Corte ' || n, $4, $4
         FROM generate_series($5::int, $6::int) n`,
        [e.empresaId, tipo, e.ana.id, reloj.ahora(), desde, hasta],
      );
    await sembrar(1, 5000);
    const enLinea = await exportar(admin, { formato: 'csv' });
    expect(enLinea.status).toBe(200);
    expect(enLinea.text.trim().split('\r\n')).toHaveLength(5001);

    await sembrar(5001, 5001);
    const aparte = await exportar(admin, { formato: 'csv' });
    expect([aparte.status, aparte.body.filas]).toEqual([202, 5001]);
    // La API sigue respondiendo mientras el archivo está pendiente.
    expect((await admin.get('/solicitudes')).status).toBe(200);
  }, 60_000);

  it('TC-167 genera 50 000 filas aparte y rechaza 50 001', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const sembrar = (desde: number, hasta: number) =>
      datos.enEmpresa(
        e.empresaId,
        `INSERT INTO solicitud (empresa_id, codigo, tipo_id, solicitante_id, estado, asunto,
           fecha_creacion, fecha_actualizacion)
         SELECT $1, 'MAS-' || n, $2, $3, 'Aprobada', 'Carga ' || n, $4, $4
         FROM generate_series($5::int, $6::int) n`,
        [e.empresaId, tipo, e.ana.id, reloj.ahora(), desde, hasta],
      );
    await sembrar(1, 50_000);

    const pedido = await exportar(admin, { formato: 'csv' });
    expect([pedido.status, pedido.body.filas]).toEqual([202, 50_000]);
    const ruta = `/exportaciones/${pedido.body.exportacionId as string}`;
    expect((await admin.get(`${ruta}/archivo`)).status).toBe(409);
    await trabajos(app);
    expect((await admin.get(ruta)).body.estado).toBe('Lista');
    const archivo = await admin.get(`${ruta}/archivo`);
    expect(archivo.text.trim().split('\r\n')).toHaveLength(50_001);

    // Solo quien la pidió.
    await datos.asignarRol(e.maria, 'gerente');
    expect((await (await conectar(app, e.maria)).get(ruta)).status).toBe(404);

    await sembrar(50_001, 50_001);
    const excedido = await exportar(admin, { formato: 'csv' });
    expect([excedido.status, excedido.body.campo]).toEqual([422, 'filtro']);
    expect(excedido.body.mensaje).toContain('50000');
  }, 120_000);

  it('TC-168 neutraliza fórmulas y conserva los números', async () => {
    const tipo = await crearTipo(admin, { adjuntos: [], etapas: [jefeDelArea] });
    for (const asunto of ['=HYPERLINK("http://evil.test")', '+1', '@SUM(A1)', '-2+3']) {
      const id = await borrador(ana, tipo, { monto: { monto: '-25.50' } }, asunto);
      await ana.post(`/solicitudes/${id}/enviar`, { version: 1 });
    }
    const csv = (await exportar(admin, { formato: 'csv' })).text;
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(csv).toContain(",'+1,");
    expect(csv).toContain(",'@SUM(A1),");
    expect(csv).toContain(",'-2+3,");
    expect(csv).toContain(',-25.5,PEN,');
    expect(csv).not.toContain("'-25.5");

    const xml = await hoja(admin, {});
    expect(xml).toContain('<v>-25.5</v>');
    expect(xml).toContain("'=HYPERLINK(");
    expect(xml).not.toContain('<f>');
  });

  it('TC-169 exportar exige permiso, respeta el alcance y se audita', async () => {
    await enviada(ana, await crearTipo(admin, { etapas: [jefeDelArea] }));
    expect((await exportar(ana, { formato: 'csv' })).status).toBe(403);

    const analista = await persona(datos, e.empresaId, 'Nadia', ['analista']);
    const respuesta = await exportar(await conectar(app, analista), { formato: 'csv' });
    expect(respuesta.status).toBe(200);
    const eventos = await datos.eventos(e.empresaId, analista.id);
    expect(eventos.some((x) => x.accion === 'solicitud.exportacion')).toBe(true);

    // El jefe de Finanzas no exporta lo de Operaciones.
    await datos.asignarRol(e.jorge, 'jefe_area');
    const propio = await exportar(await conectar(app, e.jorge), { formato: 'csv' });
    expect(propio.text.trim().split('\r\n')).toHaveLength(1);
  });
});

describe('Controles transversales', () => {
  it('TC-170 una edición sobre una versión atrasada recibe 409', async () => {
    const id = await borrador(ana, await crearTipo(admin));
    const otraSesion = await conectar(app, e.ana);
    const guardar = (cliente: Cliente, asunto: string) =>
      cliente.put(`/solicitudes/${id}`, { version: 1, asunto, valores: {} });
    expect((await guardar(ana, 'Primera')).status).toBe(200);
    expect((await guardar(otraSesion, 'Segunda')).status).toBe(409);
    expect((await detalle(ana, id)).asunto).toBe('Primera');
  });

  it('TC-171 trata las cargas de inyección como texto', async () => {
    const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
    const carga = '<script>alert(1)</script>';
    const id = await borrador(ana, tipo, { detalle: "' OR 1=1 --" }, carga);
    const visto = await ana.get(`/solicitudes/${id}`);
    expect(visto.headers['content-type']).toContain('application/json');
    expect(visto.headers['x-content-type-options']).toBe('nosniff');
    expect([visto.body.asunto, visto.body.valores.detalle]).toEqual([carga, "' OR 1=1 --"]);

    await borrador(ana, tipo, {}, 'Otra');
    const buscar = async (valor: string) =>
      (await ana.get(`/solicitudes?buscar=${encodeURIComponent(valor)}`)).body.total as number;
    expect(await buscar("' OR 1=1 --")).toBe(0);
    expect(await buscar('%')).toBe(0);
    expect(await buscar('<script>')).toBe(1);
  });

  it('TC-172 admite Unicode y recorta los extremos', async () => {
    const tipo = await crearTipo(admin);
    const id = await borrador(ana, tipo, {}, "  Iñaki O'Connor 😊  ");
    expect((await detalle(ana, id)).asunto).toBe("Iñaki O'Connor 😊");
  });

  it('TC-173 la petición 101 en un minuto recibe 429', async () => {
    reloj.avanzar(61);
    const estados: number[] = [];
    for (let i = 0; i < 101; i += 1) estados.push((await ana.get('/solicitudes')).status);
    expect(estados.slice(0, 100).every((s) => s === 200)).toBe(true);
    expect(estados[100]).toBe(429);
  }, 60_000);
});
