// R3, bloque 7: tendencias y su PDF (HU-066).
import './entorno-pruebas';
import { inflateSync } from 'node:zlib';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { diaEn } from '../src/shared/fechas';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import { Datos } from './soporte/datos';
import {
  conectar,
  crearTipo,
  decidir,
  enviada,
  escenario,
  type Escenario,
  jefeDelArea,
  persona,
} from './soporte/solicitudes';

interface Serie {
  clave: string;
  valores: (number | null)[];
  textos: string[];
}

interface Tendencias {
  desde: string;
  hasta: string;
  periodos: { clave: string; etiqueta: string }[];
  series: Serie[];
  areas: { id: string; nombre: string }[];
}

const reloj = new RelojFalso();
let app: NestExpressApplication;
let datos: Datos;
let e: Escenario;
let admin: Cliente;
let ana: Cliente;
let luis: Cliente;
let mes: string;

beforeAll(async () => {
  app = await crearApp(reloj);
  datos = await Datos.abrir();
});

beforeEach(async () => {
  reloj.avanzar(61);
  e = await escenario(datos);
  [admin, ana, luis] = await Promise.all([e.admin, e.ana, e.luis].map((u) => conectar(app, u)));
  const tipo = await crearTipo(admin, { etapas: [jefeDelArea] });
  const id = await enviada(ana, tipo);
  expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  mes = diaEn('America/Lima', reloj.ahora()).slice(0, 7);
});

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function gerencia(): Promise<Cliente> {
  return conectar(app, await persona(datos, e.empresaId, 'Gina', ['gerente', 'colaborador']));
}

const habilitar = (modulos: string) =>
  datos.enEmpresa(e.empresaId, `UPDATE empresa SET modulos = modulos || $2::text[] WHERE id = $1`, [
    e.empresaId,
    modulos,
  ]);

async function ver(cliente: Cliente, consulta = ''): Promise<Tendencias> {
  const respuesta = await cliente.get(`/reportes/tendencias${consulta}`);
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([200, undefined]);
  return respuesta.body as Tendencias;
}

const de = (t: Tendencias, clave: string) => t.series.find((s) => s.clave === clave)!;

/** El texto de un PDF generado con fuentes estándar. */
function textoDe(pdf: Buffer): string {
  const partes: string[] = [];
  const crudo = pdf.toString('latin1');
  for (const [, flujo] of crudo.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const contenido = inflateSync(Buffer.from(flujo, 'latin1')).toString('latin1');
    for (const [, lista] of contenido.matchAll(/\[([^\]]*)\] TJ/g)) {
      const hex = [...lista.matchAll(/<([0-9a-f]+)>/g)].map(([, h]) => h).join('');
      partes.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return partes.join('\n');
}

describe('HU-066 CA1: evolución mensual y trimestral', () => {
  it('sin periodo muestra los últimos doce meses, con la decisión en el actual', async () => {
    const t = await ver(await gerencia());
    expect(t.periodos).toHaveLength(12);
    expect(t.periodos.at(-1)!.clave).toBe(mes);
    expect(t.series.map((s) => s.clave)).toEqual(['decididas', 'cumplimiento', 'tiempo']);
    expect(de(t, 'decididas').valores.at(-1)).toBe(1);
    expect(de(t, 'decididas').valores[0]).toBe(0);
    expect(de(t, 'cumplimiento').textos[0]).toBe('Sin datos');
  });

  it('admite hasta 24 meses y agrupa por trimestre', async () => {
    const gina = await gerencia();
    const t = await ver(gina, '?desde=2025-01&hasta=2026-12&agrupacion=trimestre');
    expect(t.periodos).toHaveLength(8);
    const largo = await gina.get('/reportes/tendencias?desde=2024-12&hasta=2026-12');
    expect([largo.status, largo.body.campo]).toEqual([422, 'desde']);
    expect((await gina.get('/reportes/tendencias?desde=2026-13')).status).toBe(422);
    const reves = await gina.get('/reportes/tendencias?desde=2026-05&hasta=2026-04');
    expect(reves.body.campo).toBe('desde');
  });

  it('gasto y compras aparecen con su módulo, y el área filtra', async () => {
    await habilitar('{gastos,compras}');
    const gina = await gerencia();
    const t = await ver(gina);
    expect(t.series.map((s) => s.clave)).toEqual([
      'decididas',
      'cumplimiento',
      'tiempo',
      'gasto',
      'compras',
    ]);
    expect(de(t, 'gasto').textos.at(-1)).toBe('PEN 0.00');

    const otra = t.areas.find((a) => a.id === e.areas.finanzas)!;
    const filtrada = await ver(gina, `?areaId=${otra.id}`);
    expect(de(filtrada, 'decididas').valores.at(-1)).toBe(0);
  });

  it('sin permiso de reportes no hay tendencias', async () => {
    expect((await ana.get('/reportes/tendencias')).status).toBe(403);
    expect((await ana.get('/reportes/tendencias/pdf')).status).toBe(403);
  });

  it('el alcance de área solo cuenta y ofrece las áreas propias', async () => {
    await datos.asignarRol(e.luis, 'jefe_area');
    const t = await ver(await conectar(app, e.luis));
    expect(t.areas.map((a) => a.id)).toContain(e.areas.operaciones);
    expect(t.areas.map((a) => a.id)).not.toContain(e.areas.finanzas);
    expect(de(t, 'decididas').valores.at(-1)).toBe(1);
  });
});

describe('HU-066 CA2: PDF', () => {
  it('respeta filtros, indica fecha y autor, y se audita', async () => {
    const gina = await gerencia();
    const pdf = await gina.bajar(`/reportes/tendencias/pdf?desde=${mes}&hasta=${mes}`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');

    const texto = textoDe(pdf.body as Buffer);
    expect(texto).toMatch(/Generado el .+ por Gina /);
    expect(texto).toContain(`Periodo: ${mes} a ${mes}`);
    expect(texto).toContain('Etapas de aprobación decididas');
    expect(texto).not.toContain('Gasto aprobado');

    const [{ total }] = await datos.enEmpresa<{ total: number }>(
      e.empresaId,
      `SELECT count(*)::int AS total FROM auditoria_evento WHERE accion = 'reporte.exportacion'`,
    );
    expect(total).toBe(1);
  });
});
