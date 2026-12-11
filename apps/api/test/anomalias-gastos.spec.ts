// HU-045 CA2 con el detector real de gastos: importe > 3 veces la mediana de su categoría
// en 12 meses, con el criterio explicado y la fuente enlazada.
import './entorno-pruebas';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SalidaRegistro } from '../src/shared/registro';
import { Cliente, crearApp, RelojFalso } from './soporte/app';
import type { RegistroEnMemoria } from './soporte/falsos';
import { Datos } from './soporte/datos';
import {
  adjuntar,
  conectar,
  decidir,
  enviar,
  escenario,
  type Escenario,
  jefeDelArea,
  PDF,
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

afterAll(async () => {
  await datos.cerrar();
  await app.close();
});

async function crear(cliente: Cliente, ruta: string, cuerpo: object): Promise<string> {
  const respuesta = await cliente.post(ruta, cuerpo);
  expect([respuesta.status, respuesta.body.mensaje]).toEqual([201, undefined]);
  return respuesta.body.id as string;
}

async function preparar() {
  e = await escenario(datos);
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET modulos = modulos || '{gastos}'::text[] WHERE id = $1`,
    [e.empresaId],
  );
  [admin, ana, luis] = await Promise.all([e.admin, e.ana, e.luis].map((u) => conectar(app, u)));
  const tipoGasto = await crear(admin, '/categorias-gasto', {
    clase: 'tipo',
    nombre: 'Operativos',
    activo: true,
  });
  const categoria = await crear(admin, '/categorias-gasto', {
    clase: 'categoria',
    nombre: 'Movilidad',
    tipoId: tipoGasto,
    activo: true,
  });
  const centro = await crear(admin, '/centros-costo', {
    codigo: 'CC-200',
    nombre: 'Administración',
    areaId: e.areas.operaciones,
    activo: true,
  });
  const lista = await admin.get('/tipos-solicitud');
  const tipo = (
    lista.body.elementos as { id: string; sistema: string | null; version: number }[]
  ).find((t) => t.sistema === 'gasto')!;
  expect(
    (
      await admin.put(`/tipos-solicitud/${tipo.id}/flujo`, {
        version: tipo.version,
        etapas: [jefeDelArea],
      })
    ).status,
  ).toBe(204);
  expect((await admin.put('/ia/configuracion', { habilitado: true })).status).toBe(204);
  return { tipoId: tipo.id, categoria, centro };
}

async function gastoAprobado(
  base: { tipoId: string; categoria: string; centro: string },
  numero: number,
  importe: string,
): Promise<string> {
  const id = await crear(ana, '/solicitudes', {
    tipoId: base.tipoId,
    asunto: `Movilidad ${numero}`,
    valores: {
      fecha: '2026-11-30',
      categoria: base.categoria,
      area: e.areas.finanzas,
      centro_costo: base.centro,
      proveedor: `Proveedor ${numero}`,
      comprobante: `F001-${100 + numero}`,
      importe: { monto: importe },
      descripcion: `Traslado ${numero}`,
    },
  });
  await adjuntar(ana, id, PDF, 'comprobante.pdf', { requisito: 'sustento' });
  await trabajos(app);
  await enviar(ana, id);
  expect((await decidir(luis, id, 'aprobar')).status).toBe(204);
  return id;
}

interface Fila {
  id: string;
  regla: string;
  modulo: string;
  titulo: string;
  criterio: string;
  valor: number;
  referencia: number;
  enlace: string;
  estado: string;
}

it('señala el gasto muy por encima de la mediana de su categoría y explica por qué', async () => {
  const base = await preparar();
  for (let i = 1; i <= 6; i++) await gastoAprobado(base, i, `${100 + i}.00`);
  const atipico = await gastoAprobado(base, 7, '900.00');

  // Los trabajos en segundo plano ya pudieron analizar la empresa: se espera lo que exige el análisis manual.
  reloj.avanzar(11 * 60);
  const analisis = await admin.post('/ia/anomalias/analisis');
  expect([analisis.status, analisis.body.nuevas]).toEqual([200, 1]);

  const filas = (await admin.get('/ia/anomalias')).body.elementos as Fila[];
  expect(filas).toHaveLength(1);
  expect(filas[0]).toMatchObject({
    regla: 'gasto_sobre_mediana',
    modulo: 'gastos',
    estado: 'pendiente',
    valor: 900,
    enlace: `/solicitudes/${atipico}`,
  });
  expect(filas[0].referencia).toBeGreaterThan(100);
  expect(filas[0].referencia).toBeLessThan(110);
  expect(filas[0].criterio).toMatch(/3 veces la mediana.*Movilidad.*6 registros.*12 meses/);
  // Un gasto normal no se señala.
  expect(filas[0].titulo).toContain('900');
});

it('con pocos gastos en la categoría no opina', async () => {
  const base = await preparar();
  for (let i = 1; i <= 3; i++) await gastoAprobado(base, i, '100.00');
  await gastoAprobado(base, 4, '5000.00');
  // Los trabajos en segundo plano ya pudieron analizar la empresa: se espera lo que exige el análisis manual.
  reloj.avanzar(11 * 60);
  const analisis = await admin.post('/ia/anomalias/analisis');
  expect(analisis.body.nuevas).toBe(0);
});

it('quien no ve todos los gastos de la empresa no ve sus anomalías', async () => {
  const base = await preparar();
  for (let i = 1; i <= 6; i++) await gastoAprobado(base, i, '100.00');
  await gastoAprobado(base, 7, '2000.00');
  reloj.avanzar(11 * 60);
  await admin.post('/ia/anomalias/analisis');
  expect((await ana.get('/ia/anomalias')).status).toBe(403);
  expect(((await admin.get('/ia/anomalias')).body.elementos as Fila[]).length).toBe(1);
});

it('ninguna regla de los módulos habilitados falla al correr', async () => {
  await preparar();
  await datos.enEmpresa(
    e.empresaId,
    `UPDATE empresa SET modulos = modulos || '{compras,inventario}'::text[] WHERE id = $1`,
    [e.empresaId],
  );
  const registro = app.get<RegistroEnMemoria>(SalidaRegistro);
  registro.lineas.length = 0;
  reloj.avanzar(11 * 60);
  expect((await admin.post('/ia/anomalias/analisis')).status).toBe(200);
  expect(registro.lineas.filter((l) => l.includes('Falló una regla'))).toEqual([]);
});
