import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { strToU8, zipSync } from 'fflate';
import type { ClaveRol } from '../../src/modules/accesos';
import { Planificador } from '../../src/shared/tareas';
import { Cliente } from './app';
import type { Datos, UsuarioPrueba } from './datos';

/** Cuerpos de respuesta que usan las pruebas. */
export interface Detalle {
  id: string;
  codigo: string | null;
  estado: string;
  asunto: string;
  version: number;
  valores: Record<string, unknown>;
  area: { id: string; nombre: string } | null;
  formulario: { campos: { id: string }[] };
  adjuntos: {
    id: string;
    nombre: string;
    analisis: string;
    sensible: boolean;
    retiradoEn: string | null;
  }[];
  etapa: {
    numero: number;
    total: number;
    aprobadores: { id: string; nombre: string }[];
    venceEn: string | null;
    vencida: boolean;
    sinAprobador: boolean;
  } | null;
  eventos: {
    tipo: string;
    usuario: { id: string } | null;
    fecha: string;
    ronda: number;
    etapa: number | null;
    comentario: string | null;
    cambios: string[];
    de: { id: string }[];
    a: { id: string }[];
  }[];
  acciones: Record<string, boolean>;
  soloLectura: boolean;
}

/** Identificadores de una página de resultados. */
export const ids = (pagina: unknown): string[] =>
  (pagina as { elementos: { id: string }[] }).elementos.map((s) => s.id);

export interface Escenario {
  empresaId: string;
  admin: UsuarioPrueba;
  /** Colaboradora de Operaciones: la solicitante habitual. */
  ana: UsuarioPrueba;
  /** Jefe de Operaciones. */
  luis: UsuarioPrueba;
  /** Jefa de Gerencia. */
  maria: UsuarioPrueba;
  /** Aprobador de respaldo de la empresa. */
  pedro: UsuarioPrueba;
  /** Colaboradora de Finanzas. */
  rosa: UsuarioPrueba;
  /** Jefe de Finanzas. */
  jorge: UsuarioPrueba;
  /** Auditor puro. */
  carlos: UsuarioPrueba;
  areas: { gerencia: string; operaciones: string; logistica: string; finanzas: string };
}

export async function persona(
  datos: Datos,
  empresaId: string,
  nombres: string,
  roles: ClaveRol[] = ['colaborador'],
): Promise<UsuarioPrueba> {
  const nueva = await datos.usuario(empresaId);
  await datos.enEmpresa(empresaId, 'UPDATE usuario SET nombres = $1 WHERE id = $2', [
    nombres,
    nueva.id,
  ]);
  await datos.asignarRol(nueva, ...roles);
  return nueva;
}

async function area(
  datos: Datos,
  empresaId: string,
  nombre: string,
  padreId: string | null,
  jefeId: string | null,
): Promise<string> {
  const id = randomUUID();
  await datos.enEmpresa(
    empresaId,
    'INSERT INTO area (id, empresa_id, nombre, padre_id, jefe_id) VALUES ($1, $2, $3, $4, $5)',
    [id, empresaId, nombre, padreId, jefeId],
  );
  return id;
}

export async function ubicar(
  datos: Datos,
  usuario: UsuarioPrueba,
  areaId: string | null,
): Promise<void> {
  await datos.enEmpresa(usuario.empresaId, 'UPDATE usuario SET area_id = $1 WHERE id = $2', [
    areaId,
    usuario.id,
  ]);
}

/** Gerencia > Operaciones > Logística, y Finanzas (datos de la fase 2 de QA). */
export async function escenario(datos: Datos): Promise<Escenario> {
  const empresaId = await datos.empresa();
  const nueva = (nombres: string, ...roles: ClaveRol[]) =>
    persona(datos, empresaId, nombres, roles.length > 0 ? roles : ['colaborador']);
  const admin = await nueva('Adela', 'administrador', 'colaborador');
  const ana = await nueva('Ana');
  const luis = await nueva('Luis');
  const maria = await nueva('María');
  const pedro = await nueva('Pedro');
  const rosa = await nueva('Rosa');
  const jorge = await nueva('Jorge');
  const carlos = await nueva('Carlos', 'auditor');

  const gerencia = await area(datos, empresaId, 'Gerencia', null, maria.id);
  const operaciones = await area(datos, empresaId, 'Operaciones', gerencia, luis.id);
  const logistica = await area(datos, empresaId, 'Logística', operaciones, null);
  const finanzas = await area(datos, empresaId, 'Finanzas', null, jorge.id);
  await ubicar(datos, maria, gerencia);
  await ubicar(datos, ana, operaciones);
  await ubicar(datos, luis, operaciones);
  await ubicar(datos, rosa, finanzas);
  await ubicar(datos, jorge, finanzas);
  await datos.enEmpresa(empresaId, 'UPDATE empresa SET aprobador_respaldo_id = $1 WHERE id = $2', [
    pedro.id,
    empresaId,
  ]);

  return {
    empresaId,
    admin,
    ana,
    luis,
    maria,
    pedro,
    rosa,
    jorge,
    carlos,
    areas: { gerencia, operaciones, logistica, finanzas },
  };
}

export const CAMPOS = [
  { id: 'monto', etiqueta: 'Importe', tipo: 'importe', obligatorio: true, principal: true },
  { id: 'detalle', etiqueta: 'Detalle', tipo: 'texto_largo', obligatorio: false },
];

export const ADJUNTOS = [{ id: 'sustento', nombre: 'Sustento', obligatorio: false }];

export const jefeDelArea = { tipo: 'jefe_area' };
export const jefeSuperior = { tipo: 'jefe_superior' };
export const aprueba = (usuario: UsuarioPrueba, plazoHoras?: number) => ({
  tipo: 'usuario',
  usuarioId: usuario.id,
  ...(plazoHoras ? { plazoHoras } : {}),
});

export const PDF = Buffer.from('%PDF-1.4\n% documento de prueba\n');
export const INFECTADO = Buffer.from('%PDF-1.4\nEICAR-STANDARD-ANTIVIRUS-TEST-FILE\n');

export function docx(extra: Record<string, string> = {}): Buffer {
  const archivos = {
    '[Content_Types].xml': '<Types/>',
    'word/document.xml': '<document/>',
    ...extra,
  };
  return Buffer.from(
    zipSync(Object.fromEntries(Object.entries(archivos).map(([n, t]) => [n, strToU8(t)]))),
  );
}

export async function conectar(
  app: NestExpressApplication,
  usuario: UsuarioPrueba,
): Promise<Cliente> {
  const cliente = new Cliente(app);
  const { status } = await cliente.login(usuario.correo);
  if (status !== 200) throw new Error(`El inicio de sesión devolvió ${status}`);
  return cliente;
}

function exigir(respuesta: { status: number; body: unknown }, estado: number): void {
  if (respuesta.status !== estado) {
    throw new Error(
      `Se esperaba ${estado} y llegó ${respuesta.status}: ${JSON.stringify(respuesta.body)}`,
    );
  }
}

export async function crearTipo(
  admin: Cliente,
  opciones: {
    nombre?: string;
    campos?: object[];
    adjuntos?: object[];
    /** Sin etapas no se activa ningún flujo. */
    etapas?: object[];
  } = {},
): Promise<string> {
  const creado = await admin.post('/tipos-solicitud', {
    nombre: opciones.nombre ?? `Requerimiento ${randomUUID().slice(0, 8)}`,
    activo: true,
    campos: opciones.campos ?? CAMPOS,
    adjuntos: opciones.adjuntos ?? ADJUNTOS,
  });
  exigir(creado, 201);
  const id = creado.body.id as string;
  if (opciones.etapas) {
    const activado = await admin.put(`/tipos-solicitud/${id}/flujo`, {
      version: 1,
      etapas: opciones.etapas,
    });
    exigir(activado, 204);
  }
  return id;
}

export async function borrador(
  autor: Cliente,
  tipoId: string,
  valores: Record<string, unknown> = { monto: { monto: '250.00' } },
  asunto = 'Compra de útiles',
): Promise<string> {
  const creado = await autor.post('/solicitudes', { tipoId, asunto, valores });
  exigir(creado, 201);
  return creado.body.id as string;
}

export async function detalle(cliente: Cliente, id: string): Promise<Detalle> {
  const respuesta = await cliente.get(`/solicitudes/${id}`);
  exigir(respuesta, 200);
  return respuesta.body as Detalle;
}

export async function enviar(autor: Cliente, id: string): Promise<string> {
  const { version } = await detalle(autor, id);
  const respuesta = await autor.post(`/solicitudes/${id}/enviar`, { version });
  exigir(respuesta, 200);
  return respuesta.body.codigo as string;
}

export async function enviada(
  autor: Cliente,
  tipoId: string,
  valores?: Record<string, unknown>,
): Promise<string> {
  const id = await borrador(autor, tipoId, valores);
  await enviar(autor, id);
  return id;
}

export type Decision = 'aprobar' | 'rechazar' | 'observar';

export async function decidir(
  aprobador: Cliente,
  id: string,
  decision: Decision,
  comentario?: string,
) {
  const { version } = await detalle(aprobador, id);
  return aprobador.post(`/solicitudes/${id}/${decision}`, { version, comentario });
}

export async function adjuntar(
  autor: Cliente,
  solicitudId: string,
  contenido: Buffer = PDF,
  nombre = 'sustento.pdf',
  campos: Record<string, string> = {},
): Promise<string> {
  const respuesta = await autor.adjuntar(
    'post',
    `/solicitudes/${solicitudId}/adjuntos`,
    contenido,
    nombre,
    campos,
  );
  exigir(respuesta, 201);
  return respuesta.body.id as string;
}

/** Ejecuta una vez los trabajos en segundo plano. */
export async function trabajos(app: NestExpressApplication): Promise<void> {
  await app.get(Planificador, { strict: false }).ejecutarTodas();
}
