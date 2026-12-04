// HU-020, HU-055, HU-056, HU-021 y HU-058: decisiones y seguimiento.
import './entorno-pruebas';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ProveedorCorreo } from '../src/modules/correo';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import type { CorreoFalso } from './soporte/falsos';
import { ingresarConMfa } from './soporte/identidad';
import {
  adjuntar,
  aprueba,
  borrador,
  CAMPOS,
  conectar,
  crearTipo,
  decidir,
  detalle,
  enviada,
  enviar,
  escenario,
  ids,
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
let maria: Cliente;
/** Flujo de dos niveles: Luis y María. */
let dosNiveles: string;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
  await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  admin = await conectar(app, e.admin);
  ana = await conectar(app, e.ana);
  luis = await conectar(app, e.luis);
  maria = await conectar(app, e.maria);
  dosNiveles = await crearTipo(admin, { etapas: [aprueba(e.luis), aprueba(e.maria)] });
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

const accionesDe = async (empresaId: string) =>
  (await datos.eventos(empresaId)).map((x) => x.accion as string);

const reenviar = async (id: string, respuesta?: string) => {
  const { version } = await detalle(ana, id);
  return ana.post(`/solicitudes/${id}/reenviar`, { version, respuesta });
};

/** Observada por María en la segunda etapa. */
async function observadaEnSegunda(): Promise<string> {
  const id = await enviada(ana, dosNiveles);
  await decidir(luis, id, 'aprobar');
  expect((await decidir(maria, id, 'observar', 'Explique el motivo del gasto')).status).toBe(204);
  return id;
}

describe('HU-020 Aprobar, rechazar u observar', () => {
  it('TC-132 aprueba dos niveles', async () => {
    const id = await enviada(ana, dosNiveles);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
    expect((await detalle(ana, id)).estado).toBe('En revisión');
    expect((await detalle(ana, id)).etapa?.numero).toBe(2);
    expect((await decidir(maria, id, 'aprobar', 'Conforme')).status).toBe(204);
    const final = await detalle(ana, id);
    expect([final.estado, final.etapa]).toEqual(['Aprobada', null]);
    // TC-012: la decisión queda auditada (la descarga, en TC-115).
    expect(await accionesDe(e.empresaId)).toContain('solicitud.aprobacion');
  });

  it('TC-133 solo decide quien está asignado a la etapa', async () => {
    const id = await enviada(ana, dosNiveles);
    const { version } = await detalle(ana, id);
    const intentar = async (cliente: Cliente) =>
      (await cliente.post(`/solicitudes/${id}/aprobar`, { version })).status;

    // La solicitante y quien la ve sin estar asignado: 403. Quien no la ve (María todavía no
    // es la aprobadora y el jefe de Finanzas nunca): 404.
    expect(await intentar(ana)).toBe(403);
    expect(await intentar(admin)).toBe(403);
    expect(await intentar(maria)).toBe(404);
    expect(await intentar(await conectar(app, e.jorge))).toBe(404);
    expect((await detalle(ana, id)).version).toBe(version);
    const denegados = (await datos.eventos(e.empresaId, e.jorge.id)).filter(
      (x) => x.resultado === 'denegado',
    );
    expect(denegados.length).toBeGreaterThan(0);
  });

  it('TC-134 valida la longitud del comentario', async () => {
    for (const decision of ['rechazar', 'observar'] as const) {
      for (const [comentario, estado] of [
        ['x'.repeat(9), 422],
        ['x'.repeat(2001), 422],
        [' '.repeat(10), 422],
        ['x'.repeat(10), 204],
        ['ñ'.repeat(2000), 204],
      ] as const) {
        const id = await enviada(ana, dosNiveles);
        const respuesta = await decidir(luis, id, decision, comentario);
        expect([decision, comentario.length, respuesta.status]).toEqual([
          decision,
          comentario.length,
          estado,
        ]);
      }
      reloj.avanzar(61);
    }
    const id = await enviada(ana, dosNiveles);
    expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  });

  it('TC-135 una decisión registrada no se puede modificar', async () => {
    const id = await enviada(ana, dosNiveles);
    await decidir(luis, id, 'aprobar');
    for (const ruta of [`/solicitudes/${id}/decisiones/1`, `/solicitudes/${id}/eventos`]) {
      expect([404, 405]).toContain((await admin.put(ruta, { comentario: 'otro' })).status);
    }
    // Tampoco desde la aplicación sobre la base: el historial es de solo inserción.
    await expect(
      datos.enEmpresa(
        e.empresaId,
        `SELECT has_table_privilege('nexus_app',
        'solicitud_evento', 'UPDATE, DELETE') AS puede`,
      ),
    ).resolves.toEqual([{ puede: false }]);
  });

  it('TC-136 entre dos decisiones simultáneas solo prospera una', async () => {
    await datos.asignarRol(e.luis, 'gerente');
    await datos.asignarRol(e.maria, 'gerente');
    const rolId = await datos.rolId(e.empresaId, 'gerente');
    const tipo = await crearTipo(admin, { etapas: [{ tipo: 'rol', rolId, ambito: 'empresa' }] });
    const id = await enviada(ana, tipo);
    const { version } = await detalle(ana, id);

    const respuestas = await Promise.all([
      luis.post(`/solicitudes/${id}/aprobar`, { version }),
      maria.post(`/solicitudes/${id}/rechazar`, { version, comentario: 'No corresponde' }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([204, 409]);
    const final = await detalle(ana, id);
    const perdedora = respuestas.find((r) => r.status === 409);
    expect(perdedora?.body.mensaje).toContain(final.estado);
    expect(final.eventos.filter((x) => ['aprobacion', 'rechazo'].includes(x.tipo))).toHaveLength(1);
  });

  it('TC-137 un fallo del correo no revierte la decisión', async () => {
    const correo = app.get<CorreoFalso>(ProveedorCorreo, { strict: false });
    const id = await enviada(ana, dosNiveles);
    await datos.sinEmpresa(`UPDATE cola.correo SET estado = 'Omitido' WHERE estado = 'Pendiente'`);
    correo.caido = true;
    expect((await decidir(luis, id, 'rechazar', 'Falta presupuesto')).status).toBe(204);
    await trabajos(app);
    correo.caido = false;
    expect((await detalle(ana, id)).estado).toBe('Rechazada');
    const [pendiente] = await datos.sinEmpresa<{ estado: string; intentos: number }>(
      'SELECT estado, intentos FROM cola.correo WHERE destinatario = $1',
      [e.ana.correo],
    );
    expect([pendiente.estado, pendiente.intentos]).toEqual(['Pendiente', 1]);
  });
});

describe('HU-055 Subsanación', () => {
  it('TC-138 se subsana con el formulario original y el historial muestra los cambios', async () => {
    const id = await observadaEnSegunda();
    const { codigo } = await detalle(ana, id);
    const { body } = await admin.get(`/tipos-solicitud/${dosNiveles}`);
    await admin.put(`/tipos-solicitud/${dosNiveles}`, {
      version: body.version as number,
      nombre: body.nombre as string,
      activo: true,
      campos: [...CAMPOS, { id: 'nuevo', etiqueta: 'Nuevo', tipo: 'texto', obligatorio: true }],
      adjuntos: [],
    });

    const antes = await detalle(ana, id);
    expect(antes.formulario.campos.map((c) => c.id)).toEqual(['monto', 'detalle']);
    expect(antes.eventos.at(-1)?.comentario).toBe('Explique el motivo del gasto');
    await ana.put(`/solicitudes/${id}`, {
      version: antes.version,
      asunto: antes.asunto,
      valores: { ...antes.valores, detalle: 'Reposición anual' },
    });
    expect((await reenviar(id)).status).toBe(204);
    const despues = await detalle(ana, id);
    expect(despues.codigo).toBe(codigo);
    expect(despues.eventos.at(-1)?.cambios).toEqual(['Detalle']);
  });

  it('TC-139 solo responder vuelve a quien observó', async () => {
    const id = await observadaEnSegunda();
    expect((await reenviar(id)).status).toBe(422);
    expect((await reenviar(id, 'Es la reposición anual de útiles')).status).toBe(204);
    const visto = await detalle(ana, id);
    expect([visto.estado, visto.etapa?.numero]).toEqual(['En revisión', 2]);
    expect(visto.etapa?.aprobadores.map((a) => a.id)).toEqual([e.maria.id]);
  });

  it.each([
    ['cambiar el importe', { monto: { monto: '300.00' } }],
    ['cambiar un texto', { monto: { monto: '250.00' }, detalle: 'Otro' }],
  ])('TC-139 %s reinicia el flujo', async (_, valores) => {
    const id = await observadaEnSegunda();
    const { version, asunto } = await detalle(ana, id);
    await ana.put(`/solicitudes/${id}`, { version, asunto, valores });
    expect((await reenviar(id)).status).toBe(204);
    const visto = await detalle(ana, id);
    expect(visto.etapa?.numero).toBe(1);
    // Las decisiones anteriores quedan en el historial, pero Luis vuelve a decidir.
    expect(visto.eventos.filter((x) => x.tipo === 'aprobacion')).toHaveLength(1);
    expect((await detalle(luis, id)).acciones.decidir).toBe(true);
  });

  it('TC-139 un adjunto nuevo reinicia el flujo y el plazo empieza de nuevo', async () => {
    const tipo = await crearTipo(admin, {
      etapas: [aprueba(e.luis, 24), aprueba(e.maria, 24)],
    });
    const id = await enviada(ana, tipo);
    await decidir(luis, id, 'aprobar');
    await decidir(maria, id, 'observar', 'Adjunte la cotización');
    reloj.avanzar(3600);
    ana = await conectar(app, e.ana);
    await adjuntar(ana, id);
    await trabajos(app);
    expect((await reenviar(id)).status).toBe(204);
    const { etapa } = await detalle(ana, id);
    expect(etapa?.numero).toBe(1);
    expect(new Date(etapa?.venceEn as string).getTime()).toBe(
      reloj.ahora().getTime() + 24 * 3_600_000,
    );
  });

  it('TC-140 al reiniciar usa la versión de flujo del primer envío', async () => {
    const id = await observadaEnSegunda();
    const { body } = await admin.get(`/tipos-solicitud/${dosNiveles}`);
    await admin.put(`/tipos-solicitud/${dosNiveles}/flujo`, {
      version: body.version as number,
      etapas: [aprueba(e.pedro)],
    });
    const { version, asunto } = await detalle(ana, id);
    await ana.put(`/solicitudes/${id}`, {
      version,
      asunto,
      valores: { monto: { monto: '900.00' } },
    });
    await reenviar(id);
    const { etapa } = await detalle(ana, id);
    expect([etapa?.total, etapa?.aprobadores.map((a) => a.id)]).toEqual([2, [e.luis.id]]);
  });
});

describe('HU-056 Cancelación y anulación', () => {
  const cancelar = async (cliente: Cliente, id: string, motivo?: string) => {
    const { version } = await detalle(cliente, id);
    return cliente.post(`/solicitudes/${id}/cancelar`, { version, motivo });
  };

  it('TC-141 solo el solicitante cancela, en Borrador u Observada', async () => {
    const nuevo = await borrador(ana, dosNiveles);
    expect((await admin.post(`/solicitudes/${nuevo}/cancelar`, { version: 1 })).status).toBe(404);
    expect((await cancelar(ana, nuevo)).status).toBe(204);

    const enRevision = await enviada(ana, dosNiveles);
    expect((await cancelar(ana, enRevision, 'Ya no')).status).toBe(409);
    expect((await cancelar(luis, enRevision, 'Ya no')).status).toBe(403);

    const observada = await observadaEnSegunda();
    expect((await cancelar(ana, observada)).status).toBe(422);
    expect((await cancelar(ana, observada, 'Ya no se requiere')).status).toBe(204);

    const aprobada = await enviada(ana, dosNiveles);
    await decidir(luis, aprobada, 'aprobar');
    await decidir(maria, aprobada, 'aprobar');
    expect((await cancelar(ana, aprobada, 'Ya no se requiere')).status).toBe(409);
  });

  it('TC-142 Cancelada es final y conserva historial y adjuntos', async () => {
    const id = await borrador(ana, dosNiveles);
    await adjuntar(ana, id);
    await trabajos(app);
    await cancelar(ana, id);
    const visto = await detalle(ana, id);
    expect([visto.estado, visto.adjuntos.length]).toEqual(['Cancelada', 1]);
    expect(visto.eventos.map((x) => x.tipo)).toEqual(['creacion', 'cancelacion']);
    const { version } = visto;
    expect((await ana.post(`/solicitudes/${id}/enviar`, { version })).status).toBe(409);
    const editada = await ana.put(`/solicitudes/${id}`, { version, asunto: 'x', valores: {} });
    expect(editada.status).toBe(409);
  });

  it('TC-143 el administrador anula con motivo y avisa al solicitante', async () => {
    const id = await enviada(ana, dosNiveles);
    const { version } = await detalle(admin, id);
    const anular = (cliente: Cliente, motivo: string) =>
      cliente.post(`/solicitudes/${id}/anular`, { version, motivo });

    expect((await anular(luis, 'Duplicada')).status).toBe(403);
    expect((await anular(admin, '  ')).status).toBe(422);
    expect((await anular(admin, 'Duplicada')).status).toBe(204);
    expect((await detalle(ana, id)).estado).toBe('Cancelada');
    expect(await accionesDe(e.empresaId)).toContain('solicitud.anulacion');
    const avisos = await ana.get('/notificaciones');
    expect(avisos.body.elementos[0]).toMatchObject({ tipo: 'anulada', solicitudId: id });
  });

  it('TC-144 entre una anulación y una decisión solo prospera una', async () => {
    const id = await enviada(ana, dosNiveles);
    const { version } = await detalle(admin, id);
    const respuestas = await Promise.all([
      admin.post(`/solicitudes/${id}/anular`, { version, motivo: 'Duplicada' }),
      luis.post(`/solicitudes/${id}/aprobar`, { version }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([204, 409]);
  });
});

describe('HU-021 Estado e historial', () => {
  it('TC-145 muestra el historial completo en orden y con responsables', async () => {
    const id = await observadaEnSegunda();
    reloj.avanzar(60);
    await reenviar(id, 'Es la reposición anual de útiles');
    const { version } = await detalle(admin, id);
    await admin.post(`/solicitudes/${id}/reasignar`, {
      version,
      aprobadorId: e.pedro.id,
      motivo: 'Vacaciones',
    });
    const pedro = await conectar(app, e.pedro);
    await decidir(pedro, id, 'aprobar');

    const { eventos, estado } = await detalle(ana, id);
    expect(estado).toBe('Aprobada');
    expect(eventos.map((x) => [x.tipo, x.usuario?.id])).toEqual([
      ['creacion', e.ana.id],
      ['envio', e.ana.id],
      ['aprobacion', e.luis.id],
      ['observacion', e.maria.id],
      ['reenvio', e.ana.id],
      ['reasignacion', e.admin.id],
      ['aprobacion', e.pedro.id],
    ]);
    expect(eventos.every((x) => !Number.isNaN(Date.parse(x.fecha)))).toBe(true);
  });

  it('TC-146 indica etapa, aprobadores y fecha límite', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 24)] });
    const id = await enviada(ana, tipo);
    const { etapa } = await detalle(ana, id);
    expect(etapa).toMatchObject({ numero: 1, total: 1, vencida: false, sinAprobador: false });
    expect(etapa?.aprobadores).toEqual([{ id: e.luis.id, nombre: 'Luis Pérez' }]);
    expect(etapa?.venceEn).toBe(new Date(reloj.ahora().getTime() + 86_400_000).toISOString());
  });

  it('TC-147 filtra y pagina solo lo propio', async () => {
    const rosa = await conectar(app, e.rosa);
    await borrador(rosa, dosNiveles);
    for (let i = 0; i < 21; i += 1) await borrador(ana, dosNiveles);
    const filtro = '/solicitudes?estado=Borrador&desde=2026-12-03&hasta=2026-12-03';
    const primera = await ana.get(filtro);
    expect([primera.body.total, primera.body.elementos.length]).toEqual([21, 20]);
    expect((await ana.get(`${filtro}&pagina=2`)).body.elementos).toHaveLength(1);
    expect((await ana.get('/solicitudes?hasta=2026-12-02')).body.total).toBe(0);
    expect((await ana.get('/solicitudes?estado=Aprobada')).body.total).toBe(0);
    expect((await ana.get('/solicitudes?tamano=101')).status).toBe(422);
  });

  it('TC-147 filtra por código y respeta el alcance de área', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    const enOperaciones = await enviada(ana, dosNiveles);
    const rosa = await conectar(app, e.rosa);
    await enviada(rosa, dosNiveles);
    const { codigo } = await detalle(ana, enOperaciones);

    expect((await admin.get('/solicitudes')).body.total).toBe(2);
    // El jefe de Operaciones ve las de su área; en la otra solo es aprobador designado.
    const delArea = await luis.get('/solicitudes');
    expect(ids(delArea.body)).toEqual([enOperaciones]);
    expect((await admin.get(`/solicitudes?codigo=${codigo}`)).body.total).toBe(1);
  });

  it('TC-080 suma lo propio y el área con sus subáreas, sin las demás', async () => {
    // Luis: colaborador (propios) y jefe de área de Operaciones, que contiene Logística.
    await datos.asignarRol(e.luis, 'jefe_area');
    const enLogistica = await persona(datos, e.empresaId, 'Lola');
    await datos.enEmpresa(e.empresaId, 'UPDATE usuario SET area_id = $1 WHERE id = $2', [
      e.areas.logistica,
      enLogistica.id,
    ]);
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.pedro)] });
    const propia = await borrador(luis, tipo);
    const deOperaciones = await enviada(ana, tipo);
    const deLogistica = await enviada(await conectar(app, enLogistica), tipo);
    await enviada(await conectar(app, e.rosa), tipo);

    const vistas = ids((await luis.get('/solicitudes')).body);
    expect(vistas.sort()).toEqual([propia, deOperaciones, deLogistica].sort());
  });

  it('TC-148 la bandeja "Por aprobar" incluye lo asignado fuera del alcance', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.pedro)] });
    const id = await enviada(ana, tipo);
    const pedro = await conectar(app, e.pedro);
    expect((await pedro.get('/solicitudes')).body.total).toBe(0);
    const bandeja = await pedro.get('/solicitudes?bandeja=por_aprobar');
    expect(ids(bandeja.body)).toEqual([id]);
    expect((await detalle(pedro, id)).acciones.decidir).toBe(true);
  });
});

describe('HU-058 Reasignación', () => {
  const reasignar = async (id: string, aprobadorId: string, motivo = 'Vacaciones') => {
    const { version } = await detalle(admin, id);
    return admin.post(`/solicitudes/${id}/reasignar`, { version, aprobadorId, motivo });
  };

  it('TC-153 reasigna sin reiniciar el plazo y notifica', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 24)] });
    const id = await enviada(ana, tipo);
    const antes = (await detalle(ana, id)).etapa;
    reloj.avanzar(10 * 3600);
    admin = await conectar(app, e.admin);
    ana = await conectar(app, e.ana);
    maria = await conectar(app, e.maria);

    expect((await reasignar(id, e.maria.id)).status).toBe(204);
    const visto = await detalle(ana, id);
    expect(visto.estado).toBe('En revisión');
    expect(visto.etapa?.venceEn).toBe(antes?.venceEn);
    expect(visto.eventos.at(-1)).toMatchObject({ tipo: 'reasignacion', comentario: 'Vacaciones' });
    expect(await accionesDe(e.empresaId)).toContain('solicitud.reasignacion');
    const avisos = await maria.get('/notificaciones');
    expect(avisos.body.elementos[0]).toMatchObject({ tipo: 'reasignada', solicitudId: id });
  });

  it('TC-154 valida el nuevo aprobador y el motivo', async () => {
    const id = await enviada(ana, dosNiveles);
    const inactivo = await datos.usuario(e.empresaId, 'Inactivo');
    for (const usuarioId of [e.ana.id, inactivo.id, e.carlos.id]) {
      expect((await reasignar(id, usuarioId)).status).toBe(422);
    }
    expect((await reasignar(id, e.pedro.id, ' ')).status).toBe(422);
    // La reasignación prevalece sobre un cambio de jefe (HU-013 CA7).
    expect((await reasignar(id, e.pedro.id)).status).toBe(204);
    await admin.put(`/areas/${e.areas.operaciones}`, {
      nombre: 'Operaciones',
      padreId: e.areas.gerencia,
      jefeId: e.rosa.id,
      activa: true,
      version: 1,
    });
    expect((await detalle(ana, id)).etapa?.aprobadores.map((a) => a.id)).toEqual([e.pedro.id]);
  });

  it('TC-155 lista lo pendiente de una persona y lo que quedó sin aprobador', async () => {
    const tipoLuis = await crearTipo(admin, { etapas: [aprueba(e.luis)] });
    await enviada(ana, tipoLuis);
    await enviada(ana, tipoLuis);
    const deLuis = await admin.get(`/solicitudes?pendienteDe=${e.luis.id}`);
    expect(deLuis.body.total).toBe(2);

    await datos.enEmpresa(e.empresaId, 'UPDATE empresa SET aprobador_respaldo_id = NULL');
    const pedro = await conectar(app, await persona(datos, e.empresaId, 'Sin área'));
    await enviada(pedro, await crearTipo(admin, { etapas: [jefeDelArea] }));
    expect((await admin.get('/solicitudes?bandeja=sin_aprobador')).body.total).toBe(1);
  });
});

describe('Verificación con solicitudes reales de lo pendiente de bloques anteriores', () => {
  async function comoPlataforma(): Promise<Cliente> {
    const { correo, secreto } = await datos.superadmin();
    const cliente = new Cliente(app);
    await ingresarConMfa(cliente, correo, secreto, reloj);
    return cliente;
  }

  const empresaRegistrada = async (plataforma: Cliente) =>
    (await plataforma.get(`/plataforma/empresas/${e.empresaId}`)).body as Record<string, unknown>;

  it('TC-010 los archivos y las exportaciones de una empresa no salen en otra', async () => {
    const b = await escenario(datos);
    const adminB = await conectar(app, b.admin);
    const anaB = await conectar(app, b.ana);
    const tipoB = await crearTipo(adminB, { etapas: [jefeDelArea] });
    const solicitudB = await borrador(anaB, tipoB, undefined, 'Asunto reservado de B');
    const adjuntoB = await adjuntar(anaB, solicitudB);
    await trabajos(app);

    const [{ clave }] = await datos.enEmpresa<{ clave: string }>(
      b.empresaId,
      'SELECT clave FROM adjunto WHERE id = $1',
      [adjuntoB],
    );
    expect(clave).toContain(b.empresaId);
    expect(clave).not.toContain(e.empresaId);
    expect((await admin.post(`/adjuntos/${adjuntoB}/enlace`)).status).toBe(404);

    await enviada(ana, dosNiveles);
    const csv = await admin.post('/solicitudes/exportar', { formato: 'csv' });
    expect(csv.status).toBe(200);
    expect(csv.text).not.toContain('Asunto reservado de B');
  });

  it('TC-063 la moneda base no cambia cuando ya hay importes', async () => {
    await enviada(ana, dosNiveles);
    const plataforma = await comoPlataforma();
    const { version } = await empresaRegistrada(plataforma);
    const respuesta = await plataforma.put(`/plataforma/empresas/${e.empresaId}`, {
      version,
      razonSocial: 'Comercial Andina SAC',
      nombreComercial: 'Andina',
      identificadorTributario: `20${randomInt(100_000_000, 999_999_999)}`,
      pais: 'PE',
      direccion: 'Av. Arequipa 100',
      moneda: 'USD',
      zonaHoraria: 'America/Lima',
      correoContacto: 'contacto@andina.test',
      telefonoContacto: '+51987654321',
    });
    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'MONEDA_CON_OPERACIONES']);
  });

  it('TC-069 la suspensión pausa el plazo de las etapas', async () => {
    const tipo = await crearTipo(admin, { etapas: [aprueba(e.luis, 24)] });
    const id = await enviada(ana, tipo);
    const antes = Date.parse((await detalle(ana, id)).etapa?.venceEn as string);
    const plataforma = await comoPlataforma();
    const estado = (nuevo: string) =>
      plataforma.post(`/plataforma/empresas/${e.empresaId}/estado`, {
        estado: nuevo,
        motivo: 'Prueba',
      });
    expect((await estado('Suspendida')).status).toBeLessThan(300);
    reloj.avanzar(48 * 3600);
    // Suspendida: ningún aviso de vencimiento.
    await trabajos(app);
    const otra = await comoPlataforma();
    expect(
      (
        await otra.post(`/plataforma/empresas/${e.empresaId}/estado`, {
          estado: 'Activa',
          motivo: 'Prueba',
        })
      ).status,
    ).toBeLessThan(300);
    ana = await conectar(app, e.ana);
    const despues = await detalle(ana, id);
    const corrido = (Date.parse(despues.etapa?.venceEn as string) - antes) / 3_600_000;
    expect(Math.round(corrido)).toBe(48);
    expect(despues.etapa?.vencida).toBe(false);
  });

  it('TC-071 cuenta las solicitudes abiertas y deniega el módulo conservándolas', async () => {
    const id = await enviada(ana, dosNiveles);
    await borrador(ana, dosNiveles);
    const plataforma = await comoPlataforma();
    const modulos = `/plataforma/empresas/${e.empresaId}/modulos`;
    expect((await plataforma.get(modulos)).body).toContainEqual({
      modulo: 'solicitudes',
      habilitado: true,
      procesosAbiertos: 2,
    });
    await plataforma.put(modulos, { modulos: ['configuracion', 'documentos'] });
    expect((await ana.get(`/solicitudes/${id}`)).status).toBe(403);
    await plataforma.put(modulos, { modulos: ['configuracion', 'solicitudes', 'documentos'] });
    expect((await detalle(ana, id)).estado).toBe('En revisión');
  });

  it('TC-078 no desactiva un área con solicitudes abiertas', async () => {
    await enviada(ana, dosNiveles);
    // Sin usuarios ni subáreas activas, quedan solo las solicitudes.
    await datos.enEmpresa(e.empresaId, 'UPDATE usuario SET area_id = NULL WHERE area_id = $1', [
      e.areas.operaciones,
    ]);
    await datos.enEmpresa(e.empresaId, 'UPDATE area SET activa = false WHERE id = $1', [
      e.areas.logistica,
    ]);
    const respuesta = await admin.put(`/areas/${e.areas.operaciones}`, {
      nombre: 'Operaciones',
      padreId: e.areas.gerencia,
      jefeId: e.luis.id,
      activa: false,
      version: 1,
    });
    expect(respuesta.status).toBe(409);
  });
});

describe('Borrador con envío posterior', () => {
  it('conserva la solicitud sin código hasta el primer envío', async () => {
    const id = await borrador(ana, dosNiveles);
    expect((await detalle(ana, id)).codigo).toBeNull();
    expect(await enviar(ana, id)).toMatch(/^SOL-2026-\d{6}$/);
  });
});
