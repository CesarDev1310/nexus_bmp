/**
 * Carga datos de negocio para la demostración (nunca en producción). Opera la API real, en el
 * mismo proceso, como lo haría cada persona de «Comercial Andina SAC»: así los datos nacen con sus
 * permisos, flujos, notificaciones y auditoría, y no hay nada insertado por fuera de las reglas.
 *
 * Requiere `npm run db:seed`. Puede repetirse: lo que ya existe se omite.
 */
import 'reflect-metadata';
import { Client } from 'pg';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';
import { cargarArchivoEnv } from '../src/shared/entorno';
import { Planificador } from '../src/shared/tareas';
import { Cliente } from '../test/soporte/app';
import { codigoDemo } from './mfa-demo';

cargarArchivoEnv();
if (process.env.NODE_ENV === 'production') {
  throw new Error('La carga de demostración no corre en producción.');
}
process.env.TAREAS_ACTIVAS = '0';
process.env.TRUST_PROXY = '1';
process.env.ANTIVIRUS_MODO = 'simulado';

const CLAVE = process.env.SEED_PASSWORD ?? 'Clave-Prueba-2026!';
const EMPRESA = '0a000000-0000-4000-8000-000000000001';
const PDF = Buffer.from('%PDF-1.4\n% documento de demostración\n');

const dia = (desplazamiento = 0): string => {
  const f = new Date();
  f.setUTCDate(f.getUTCDate() + desplazamiento);
  return f.toISOString().slice(0, 10);
};
const mes = (desplazamiento = 0): string => {
  const f = new Date();
  f.setUTCMonth(f.getUTCMonth() + desplazamiento, 1);
  return f.toISOString().slice(0, 7);
};

type Respuesta = { status: number; body: Record<string, unknown> };

/** Exige uno de los estados esperados y devuelve el cuerpo. */
function exigir(r: Respuesta, que: string, ...estados: number[]): Record<string, unknown> {
  if (!estados.includes(r.status)) {
    throw new Error(`${que}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  }
  return r.body;
}

/** Los listados responden con una página `{ elementos }` o con un arreglo directo. */
const filas = <T>(cuerpo: unknown): T[] =>
  (Array.isArray(cuerpo) ? cuerpo : ((cuerpo as { elementos?: T[] }).elementos ?? [])) as T[];

const resumen: { seccion: string; resultado: string }[] = [];

async function seccion(nombre: string, accion: () => Promise<string | void>): Promise<void> {
  try {
    const detalle = await accion();
    resumen.push({ seccion: nombre, resultado: `ok${detalle ? ` — ${detalle}` : ''}` });
  } catch (error) {
    resumen.push({ seccion: nombre, resultado: `FALLÓ — ${(error as Error).message}` });
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error'],
    rawBody: true,
  });
  configurarApp(app);
  await app.init();

  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    database: process.env.DB_NAME ?? 'nexus',
    user: 'nexus_migrator',
    password: process.env.DB_MIGRATOR_PASSWORD,
  });
  await db.connect();
  const idDe = async (correo: string): Promise<string> =>
    (
      await db.query<{ id: string }>(
        'SELECT usuario_id AS id FROM identidad.cuenta WHERE correo = $1',
        [correo],
      )
    ).rows[0].id;

  const entrar = async (correo: string): Promise<Cliente> => {
    const c = new Cliente(app);
    const primero = await c.login(correo, CLAVE);
    const cuerpo = primero.body as { mfaRequerido?: boolean; desafio?: string };
    if (primero.status !== 200) throw new Error(`Ingreso de ${correo}: ${primero.status}`);
    if (cuerpo.mfaRequerido) {
      const segundo = await c.post('/auth/mfa', {
        desafio: cuerpo.desafio,
        codigo: codigoDemo(),
      });
      if (segundo.status !== 200) throw new Error(`Segundo factor de ${correo}`);
    }
    return c;
  };

  /** Despacha correos, antimalware y avisos pendientes. */
  const trabajos = async (vueltas = 2): Promise<void> => {
    const planificador = app.get(Planificador, { strict: false });
    for (let vuelta = 0; vuelta < vueltas; vuelta += 1) await planificador.ejecutarTodas();
  };

  const personas: Record<string, Cliente> = {};
  const como = async (clave: string, correo: string): Promise<Cliente> =>
    (personas[clave] ??= await entrar(correo));

  /** Consulta con el contexto de la empresa: las tablas operativas tienen RLS también para el dueño. */
  const enEmpresa = async <T extends object>(sql: string): Promise<T[]> => {
    await db.query('BEGIN');
    try {
      await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [EMPRESA]);
      return (await db.query(sql)).rows as T[];
    } finally {
      await db.query('ROLLBACK');
    }
  };
  const yaCargado = (
    await enEmpresa(`SELECT 1 FROM proveedor WHERE identificador = '20111111111' LIMIT 1`)
  ).length;
  if (yaCargado) {
    console.log('La demostración ya estaba cargada: no se repite.');
    await app.close();
    await db.end();
    return;
  }

  const hoy = dia();
  const andina = (n: string) => `${n}@andina.test`;

  // ───────────────────────── Plataforma: plan con precio y suscripción ─────────────────────────
  await seccion('Plan y suscripción (HU-050, HU-071)', async () => {
    const sa = await como('super', 'super1@nexus.test');
    const modulos = [
      'configuracion',
      'solicitudes',
      'compras',
      'inventario',
      'gastos',
      'documentos',
      'tareas',
      'reportes',
      'auditoria',
    ];
    const plan = exigir(
      await sa.post('/plataforma/planes', {
        nombre: 'Plan Profesional',
        maxUsuarios: 50,
        maxAlmacenamientoMb: 5120,
        modulos,
        activo: true,
        precio: 1200,
        moneda: 'PEN',
        meses: 12,
      }),
      'plan',
      201,
    );
    // La suscripción vence en 20 días: «Mi plan» ofrece renovar y pagar.
    exigir(
      await sa.post(`/plataforma/empresas/${EMPRESA}/suscripciones`, {
        planId: plan.id,
        inicio: dia(-345),
        fin: dia(20),
      }),
      'suscripción',
      201,
    );
  });

  // ───────────────────────── Administración de la empresa ─────────────────────────
  const admin = await como('admin', andina('admin.a'));
  await seccion('Asistente de IA habilitado (HU-044)', async () => {
    exigir(await admin.put('/ia/configuracion', { habilitado: true }), 'ia', 204);
  });

  let centro = '';
  let categoria = '';
  let categoriaUtiles = '';
  const tipos: Record<string, { id: string; version: number }> = {};
  await seccion('Flujos de compra y gasto, centros y categorías (HU-061, HU-031)', async () => {
    const lista = filas<{
      id: string;
      nombre: string;
      sistema: string | null;
      version: number;
    }>(exigir(await admin.get('/tipos-solicitud'), 'tipos', 200));
    for (const t of lista) tipos[t.sistema ?? t.nombre] = { id: t.id, version: t.version };
    for (const sistema of ['compra', 'gasto']) {
      exigir(
        await admin.put(`/tipos-solicitud/${tipos[sistema].id}/flujo`, {
          version: tipos[sistema].version,
          etapas: [{ tipo: 'jefe_area' }],
        }),
        `flujo ${sistema}`,
        204,
      );
    }
    const centros = filas<{ id: string; codigo: string }>(
      exigir(await admin.get('/centros-costo'), 'centros', 200),
    );
    centro = centros.find((c) => c.codigo === 'CC-001')!.id;
    const finanzas = (
      await enEmpresa<{ id: string }>(`SELECT id FROM area WHERE nombre = 'Finanzas'`)
    )[0];
    exigir(
      await admin.post('/centros-costo', {
        codigo: 'CC-002',
        nombre: 'Administración',
        areaId: finanzas.id,
        activo: true,
      }),
      'centro',
      201,
    );
    const cats = filas<{ id: string; nombre: string; clase: string }>(
      exigir(await admin.get('/categorias-gasto'), 'categorías', 200),
    );
    categoria = cats.find((c) => c.nombre === 'Movilidad')!.id;
    categoriaUtiles = cats.find((c) => c.nombre === 'Útiles de oficina')!.id;
  });

  // ───────────────────────── Solicitudes (HU-018 a HU-021, HU-055) ─────────────────────────
  const ana = await como('ana', andina('ana.perez'));
  const luis = await como('luis', andina('luis.rojas'));
  const maria = await como('maria', andina('maria.gomez'));

  const detalle = async (c: Cliente, id: string) =>
    exigir(await c.get(`/solicitudes/${id}`), 'detalle', 200) as {
      version: number;
      codigo: string;
    };
  const enviar = async (c: Cliente, id: string) =>
    exigir(
      await c.post(`/solicitudes/${id}/enviar`, { version: (await detalle(c, id)).version }),
      'enviar',
      200,
    );
  const decidir = async (c: Cliente, id: string, d: string, comentario?: string) =>
    exigir(
      await c.post(`/solicitudes/${id}/${d}`, {
        version: (await detalle(c, id)).version,
        comentario,
      }),
      d,
      204,
    );
  const nueva = async (c: Cliente, tipoId: string, asunto: string, valores: object) =>
    exigir(await c.post('/solicitudes', { tipoId, asunto, valores }), asunto, 201).id as string;

  await seccion('Solicitudes en distintos estados', async () => {
    const lista = filas<{ id: string; nombre: string }>(
      exigir(await ana.get('/tipos-solicitud'), 'tipos', 200),
    );
    const compra = lista.find((t) => t.nombre === 'Compra de bienes')!.id;
    const capacitacion = lista.find((t) => t.nombre === 'Capacitación')!.id;
    const monto = (m: string) => ({ monto: { monto: m }, detalle: 'Reposición del área' });

    const s1 = await nueva(ana, compra, 'Laptops para el equipo comercial', monto('5400.00'));
    await enviar(ana, s1);
    await decidir(luis, s1, 'aprobar', 'Aprobado, entra en el presupuesto del trimestre.');
    const s2 = await nueva(ana, compra, 'Sillas ergonómicas', monto('1800.00'));
    await enviar(ana, s2);
    await decidir(luis, s2, 'rechazar', 'No hay presupuesto este mes; reenviar en enero.');
    const s3 = await nueva(ana, compra, 'Proyector de sala', monto('950.00'));
    await enviar(ana, s3);
    await decidir(luis, s3, 'observar', 'Adjunte una cotización y vuelva a enviar.');
    const s4 = await nueva(ana, compra, 'Útiles de oficina del mes', monto('320.00'));
    await enviar(ana, s4);
    await nueva(ana, compra, 'Borrador: mobiliario de recepción', monto('2100.00'));
    const c1 = await nueva(ana, capacitacion, 'Curso de Excel avanzado', {
      curso: 'Excel avanzado',
      modalidad: 'Virtual',
      inicio: dia(15),
    });
    await enviar(ana, c1);
    await decidir(luis, c1, 'aprobar');
    const c2 = await nueva(ana, capacitacion, 'Taller de liderazgo', {
      curso: 'Liderazgo',
      modalidad: 'Presencial',
    });
    await enviar(ana, c2);
    await decidir(luis, c2, 'aprobar');
    // Segunda etapa (gerencia): queda pendiente para mostrar el flujo de dos niveles.
    void maria;
    return '7 solicitudes: aprobada, rechazada, observada, pendientes y borrador';
  });

  // ───────────────────────── Compras (HU-023 a HU-027) ─────────────────────────
  await seccion('Proveedores, cotizaciones, orden y recepción', async () => {
    const carla = await como('carla', andina('carla.vega'));
    const proveedor = async (razonSocial: string, identificador: string, rubro: string) =>
      exigir(
        await carla.post('/proveedores', {
          razonSocial,
          identificador,
          pais: 'PE',
          rubro,
          contactoNombre: 'Contacto comercial',
          contactoCorreo: `ventas@${identificador}.test`,
          contactoTelefono: '+51987654321',
          condicionesPago: 'Crédito a 30 días',
          cuenta: '002-193-001234567890',
          activo: true,
        }),
        razonSocial,
        201,
      ).id as string;
    const papelera = await proveedor('Papelera Central SAC', '20111111111', 'Útiles de oficina');
    const tecno = await proveedor('Tecnología Andina SAC', '20222222222', 'Equipos de cómputo');
    const muebles = await proveedor('Muebles del Perú SAC', '20333333333', 'Mobiliario');

    const lineas = [
      {
        clase: 'bien',
        descripcion: 'Resma de papel A4',
        cantidad: '40',
        unidad: 'unidad',
        precio: '11.50',
        tasa: '18',
      },
      {
        clase: 'servicio',
        descripcion: 'Entrega e instalación',
        cantidad: '1',
        unidad: 'servicio',
        precio: '150.00',
        tasa: '0',
      },
    ];
    const solicitud = await nueva(ana, tipos.compra.id, 'Papel e instalación del trimestre', {
      centro_costo: centro,
      justificacion: 'Reposición trimestral de papelería',
      lineas,
      total: { moneda: 'PEN' },
    });
    await enviar(ana, solicitud);
    await decidir(luis, solicitud, 'aprobar');
    const lineasAprobadas = (await detalle(ana, solicitud)) as unknown as {
      valores: { lineas: { id: string }[] };
    };
    const [papel] = lineasAprobadas.valores.lineas;

    // Dos cotizaciones, una elegida con justificación.
    const cotizar = async (proveedorId: string, precio: string, plazoDias: number) => {
      const id = exigir(
        await carla.post('/cotizaciones', { solicitudId: solicitud, proveedorId }),
        'cotización',
        201,
      ).id as string;
      exigir(
        await carla.put(`/cotizaciones/${id}`, {
          version: 1,
          precio,
          moneda: 'PEN',
          plazoDias,
          condiciones: 'Pago a 30 días',
          vigenteHasta: dia(30),
        }),
        'cotización respondida',
        204,
      );
      exigir(
        await carla.adjuntar('post', '/documentos', PDF, 'cotizacion.pdf', {
          nombre: 'Cotización',
          categoria: 'Cotizaciones',
          entidadTipo: 'cotizacion',
          entidadId: id,
        }),
        'adjunto de cotización',
        201,
      );
      return id;
    };
    const cotA = await cotizar(papelera, '610.00', 4);
    await cotizar(muebles, '690.00', 2);
    await trabajos();
    const comparacion = exigir(
      await carla.get(`/cotizaciones?solicitudId=${solicitud}`),
      'comparación',
      200,
    ) as unknown as { cotizaciones: { id: string; version: number }[] };
    const elegida = comparacion.cotizaciones.find((c) => c.id === cotA)!;
    exigir(
      await carla.post(`/cotizaciones/${cotA}/eleccion`, {
        version: elegida.version,
        justificacion: 'Menor precio con plazo aceptable.',
      }),
      'elección',
      204,
    );

    const orden = exigir(
      await carla.post('/ordenes-compra', {
        solicitudId: solicitud,
        proveedorId: papelera,
        lineas: [{ lineaSolicitud: papel.id, cantidad: '40' }],
      }),
      'orden',
      201,
    ).id as string;
    const version = async () =>
      (exigir(await carla.get(`/ordenes-compra/${orden}`), 'orden', 200) as { version: number })
        .version;
    exigir(
      await carla.post(`/ordenes-compra/${orden}/emision`, { version: await version() }),
      'emisión',
      204,
    );
    exigir(
      await carla.post(`/ordenes-compra/${orden}/recepciones`, {
        version: await version(),
        fecha: hoy,
        lineas: [{ numero: 1, cantidad: '25' }],
      }),
      'recepción parcial',
      201,
    );
    void tecno;
    return '3 proveedores, 2 cotizaciones, orden emitida con recepción parcial';
  });

  // ───────────────────────── Gastos (HU-031, HU-062, HU-045) ─────────────────────────
  await seccion('Gastos aprobados y un gasto atípico para el análisis de anomalías', async () => {
    const areaId = (
      await enEmpresa<{ id: string }>(`SELECT id FROM area WHERE nombre = 'Finanzas'`)
    )[0].id;
    const importes = ['48.00', '55.50', '52.00', '61.00', '47.50', '58.00', '50.00', '980.00'];
    let n = 0;
    for (const importe of importes) {
      n += 1;
      const id = await nueva(ana, tipos.gasto.id, `Movilidad ${n}`, {
        fecha: dia(-20 * n),
        categoria,
        area: areaId,
        centro_costo: centro,
        proveedor: 'Taxis Lima SAC',
        comprobante: `F001-${1000 + n}`,
        importe: { monto: importe },
        descripcion: n === importes.length ? 'Traslado a provincia' : 'Traslado a clientes',
      });
      exigir(
        await ana.adjuntar('post', `/solicitudes/${id}/adjuntos`, PDF, 'comprobante.pdf', {
          requisito: 'sustento',
        }),
        'comprobante',
        201,
      );
      await trabajos(1);
      await enviar(ana, id);
      await decidir(luis, id, 'aprobar');
    }
    return `${importes.length} gastos aprobados (uno de 980.00 frente a una mediana de ~52)`;
  });

  await seccion('Presupuestos (HU-033)', async () => {
    const felix = await como('felix', andina('felix.ramos'));
    const areaId = (
      await enEmpresa<{ id: string }>(`SELECT id FROM area WHERE nombre = 'Finanzas'`)
    )[0].id;
    for (const [periodo, monto, cat] of [
      [mes(0), '1500.00', categoria],
      [mes(0), '900.00', categoriaUtiles],
    ] as const) {
      const id = exigir(
        await felix.post('/presupuestos', { periodo, areaId, categoriaId: cat, monto }),
        'presupuesto',
        201,
      ).id as string;
      exigir(await maria.post(`/presupuestos/${id}/aprobacion`, { version: 1 }), 'aprobación', 204);
    }
  });

  // ───────────────────────── Inventario (HU-028 a HU-030) ─────────────────────────
  await seccion('Almacenes, productos, movimientos, activos y mantenimientos', async () => {
    const hugo = await como('hugo', andina('hugo.torres'));
    const crear = async (ruta: string, cuerpo: object) =>
      exigir(await hugo.post(ruta, cuerpo), ruta, 201).id as string;
    const central = await crear('/inventario/almacenes', {
      codigo: 'ALM-01',
      nombre: 'Almacén central',
      ubicaciones: ['Pasillo A', 'Pasillo B'],
      activo: true,
    });
    const norte = await crear('/inventario/almacenes', {
      codigo: 'ALM-02',
      nombre: 'Almacén norte',
      ubicaciones: ['Estante 1'],
      activo: true,
    });
    const producto = (sku: string, nombre: string, categoriaP: string, unidad: string) =>
      crear('/inventario/productos', {
        sku,
        nombre,
        categoria: categoriaP,
        unidad,
        decimales: 0,
        activo: true,
      });
    const papel = await producto('PAP-A4', 'Papel A4', 'Útiles', 'paquete');
    const toner = await producto('TON-HP', 'Tóner HP 105A', 'Suministros', 'unidad');
    const cables = await producto('CAB-RJ45', 'Cable de red RJ45', 'Tecnología', 'unidad');
    await producto('LAP-14', 'Laptop 14 pulgadas', 'Tecnología', 'unidad');
    const mover = async (
      tipo: string,
      productoId: string,
      almacenId: string,
      cantidad: string,
      motivo: string,
    ) =>
      exigir(
        await hugo.post('/inventario/movimientos', {
          tipo,
          productoId,
          almacenId,
          cantidad,
          motivo,
        }),
        `movimiento ${tipo}`,
        201,
      );
    await mover('entrada', papel, central, '120', 'Compra inicial');
    await mover('salida', papel, central, '35', 'Consumo de oficinas');
    await mover('entrada', toner, central, '12', 'Compra inicial');
    await mover('entrada', cables, norte, '30', 'Compra inicial');
    // Un mínimo que el tóner ya cruzó: genera el aviso de reposición.
    exigir(
      await hugo.put(`/inventario/productos/${toner}/limites/${central}`, {
        minimo: '10',
        maximo: '40',
      }),
      'límites',
      204,
    );
    await mover('salida', toner, central, '5', 'Impresoras de Finanzas');

    const activo = exigir(
      await hugo.post('/activos', {
        codigo: 'AC-0001',
        descripcion: 'Laptop del área comercial',
        serie: 'SN-77121',
        ubicacion: 'Oficina 2',
      }),
      'activo',
      201,
    ).id as string;
    const v = async () =>
      (exigir(await hugo.get(`/activos/${activo}`), 'activo', 200) as { version: number }).version;
    exigir(
      await hugo.post(`/activos/${activo}/asignar`, {
        version: await v(),
        responsableId: await idDe(andina('ana.perez')),
      }),
      'asignación',
      204,
    );
    exigir(
      await hugo.post(`/activos/${activo}/mantenimientos`, {
        tipo: 'preventivo',
        fecha: dia(-30),
        detalle: 'Limpieza y actualización',
        costo: '80.50',
      }),
      'mantenimiento',
      201,
    );
    return '2 almacenes, 4 productos, 5 movimientos (tóner bajo el mínimo), 1 activo';
  });

  // ───────────────────────── Tareas, documentos y reglas ─────────────────────────
  await seccion('Tareas (HU-036)', async () => {
    const responsableId = await idDe(andina('ana.perez'));
    const tarea = (titulo: string, prioridad: string, desplazamiento: number) =>
      luis.post('/tareas', {
        titulo,
        descripcion: 'Asignada desde la demostración',
        prioridad,
        fechaLimite: dia(desplazamiento),
        responsableId,
      });
    exigir(await tarea('Ordenar el archivo de noviembre', 'Media', 5), 'tarea', 201);
    exigir(await tarea('Conciliar los vales de caja', 'Alta', 2), 'tarea', 201);
    exigir(await tarea('Actualizar el inventario de útiles', 'Baja', 12), 'tarea', 201);
  });

  await seccion('Documentos con vencimiento (HU-063, HU-035)', async () => {
    const id = exigir(
      await admin.adjuntar('post', '/documentos', PDF, 'poliza-seguro.pdf', {
        nombre: 'Póliza de seguro de oficinas',
        categoria: 'Contratos',
        entidadTipo: 'empresa',
      }),
      'documento',
      201,
    ).id as string;
    await admin.adjuntar('post', '/documentos', PDF, 'politica-viajes.pdf', {
      nombre: 'Política de viajes',
      categoria: 'Políticas',
      entidadTipo: 'empresa',
    });
    const doc = exigir(await admin.get(`/documentos/${id}`), 'documento', 200) as {
      version: number;
    };
    exigir(
      await admin.put(`/documentos/${id}/vencimiento`, {
        version: doc.version,
        venceEl: dia(12),
        responsables: [await idDe(andina('admin.a'))],
      }),
      'vencimiento',
      204,
    );
  });

  await seccion('Regla de automatización y credencial de API (HU-038, HU-048)', async () => {
    exigir(
      await admin.post('/automatizaciones/reglas', {
        nombre: 'Avisar a Finanzas de tareas nuevas',
        entidad: 'tarea',
        evento: 'creacion',
        condiciones: [],
        accion: {
          tipo: 'notificar',
          usuarioId: await idDe(andina('rosa.quispe')),
          mensaje: 'Hay una tarea nueva en la empresa',
        },
        activa: true,
      }),
      'regla',
      201,
    );
    exigir(
      await admin.post('/integraciones/credenciales', {
        nombre: 'ERP contable',
        alcances: ['tareas.consultar', 'tareas.crear'],
        limiteMinuto: 60,
        venceEl: dia(90),
      }),
      'credencial',
      201,
    );
  });

  // ───────────────────────── Asistente de IA (HU-044, HU-045, HU-072) ─────────────────────────
  await seccion('Asistente: consultas, resumen y anomalías', async () => {
    exigir(
      await ana.post('/ia/consultas', { pregunta: '¿Qué solicitudes tengo pendientes?' }),
      'consulta',
      200,
    );
    exigir(
      await luis.post('/ia/consultas', { pregunta: 'Resume los gastos de movilidad aprobados' }),
      'consulta',
      200,
    );
    // El trabajo programado corrió al cargar los primeros gastos y el pedido manual espera unos
    // minutos: se reinicia esa espera para analizar ya con todo el historial.
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.empresa_id', $1, true)`, [EMPRESA]);
    await db.query('UPDATE ia_configuracion SET ultimo_analisis = NULL');
    await db.query('COMMIT');
    // Si el trabajo programado ya analizó hace poco, el pedido manual responde 409: es lo esperado.
    exigir(await admin.post('/ia/anomalias/analisis'), 'análisis', 200, 409);
    const anomalias = filas<unknown>(exigir(await admin.get('/ia/anomalias'), 'anomalías', 200));
    return `${anomalias.length} anomalías detectadas`;
  });

  // Despacha correos, antimalware y avisos pendientes.
  await seccion('Trabajos en segundo plano', async () => {
    await trabajos(3);
  });

  await app.close();
  await db.end();
  for (const { seccion: s, resultado } of resumen)
    console.log(`${resultado.startsWith('ok') ? '✔' : '✘'} ${s}: ${resultado}`);
  if (resumen.some((r) => r.resultado.startsWith('FALLÓ'))) process.exitCode = 1;
}

main().catch((error: Error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
