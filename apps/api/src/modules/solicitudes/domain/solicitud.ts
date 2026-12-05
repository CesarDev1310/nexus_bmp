/** Solicitudes, sus etapas y su historial (sección 4.1). */
import type { AdjuntoRequerido, Campo, Valores } from './campos';
import type { DefinicionEtapa, Origen } from './flujo';

export const ESTADOS_SOLICITUD = [
  'Borrador',
  'En revisión',
  'Observada',
  'Aprobada',
  'Rechazada',
  'Cancelada',
  'Cerrada',
] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

/** Sección 2.2, "procesos abiertos". */
export const ESTADOS_ABIERTOS: readonly EstadoSolicitud[] = [
  'Borrador',
  'En revisión',
  'Observada',
];

/** Estados en que el solicitante puede cambiar su contenido (HU-034 CA5). */
export const editable = (estado: EstadoSolicitud): boolean =>
  estado === 'Borrador' || estado === 'Observada';

/** HU-057 CA1. */
export const puedeCerrarse = (estado: EstadoSolicitud): boolean =>
  estado === 'Aprobada' || estado === 'Rechazada';

/** Tipos que trae la plataforma, con formulario fijo. */
export type Sistema = 'compra' | 'gasto' | 'rendicion';

/** Los gastos y sus rendiciones no se cierran ni los anula un administrador (sección 4.2). */
export const esDeGastos = (sistema: Sistema | null | undefined): boolean =>
  sistema === 'gasto' || sistema === 'rendicion';

export interface TipoSolicitud {
  id: string;
  sistema: Sistema | null;
  nombre: string;
  activo: boolean;
  versionActual: number;
  flujoActual: number | null;
  version: number;
}

export interface Formulario {
  campos: Campo[];
  adjuntos: AdjuntoRequerido[];
}

/** El contenido tal como se envió. */
export interface Contenido {
  asunto: string;
  valores: Valores;
  adjuntos: string[];
}

export interface Solicitud {
  id: string;
  /** Se asigna en el primer envío. */
  codigo: string | null;
  tipoId: string;
  tipoVersion: number | null;
  flujoVersion: number | null;
  /** Ruta condicional elegida al enviar; nulo es la ruta por defecto (HU-060). */
  ruta: number | null;
  solicitanteId: string;
  areaId: string | null;
  /** Imputación de una compra; se fija al enviar. */
  centroCostoId: string | null;
  estado: EstadoSolicitud;
  asunto: string;
  valores: Valores;
  /** Importe principal (D-15). */
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  conImportes: boolean;
  ronda: number;
  etapaActual: number | null;
  enviado: Contenido | null;
  fechaCreacion: Date;
  fechaEnvio: Date | null;
  fechaActualizacion: Date;
  version: number;
}

export type EstadoEtapa = 'Activa' | 'Aprobada' | 'Rechazada' | 'Observada' | 'Anulada';

export interface Etapa {
  id: string;
  solicitudId: string;
  ronda: number;
  numero: number;
  definicion: DefinicionEtapa;
  estado: EstadoEtapa;
  aprobadores: string[];
  /** Todos los que estuvieron asignados. */
  asignados: string[];
  origen: Origen;
  inicio: Date;
  venceEn: Date | null;
  vencidaNotificadaEn: Date | null;
  decididoPor: string | null;
  decididoEn: Date | null;
}

export type Resultado = 'aprobacion' | 'rechazo' | 'observacion';
export const DECISIONES: readonly Resultado[] = ['aprobacion', 'rechazo', 'observacion'];

export type TipoEvento =
  | Resultado
  | 'creacion'
  | 'envio'
  | 'reenvio'
  | 'cancelacion'
  | 'anulacion'
  | 'reasignacion'
  | 'aprobadores'
  | 'vencimiento'
  | 'cierre'
  | 'modificacion_cerrada'
  /** Un gasto cambió de estado junto con su rendición (HU-032). */
  | 'rendicion';

export interface Evento {
  tipo: TipoEvento;
  usuarioId: string | null;
  fecha: Date;
  ronda: number;
  etapa: number | null;
  comentario: string | null;
  detalle: DetalleEvento;
}

export interface DetalleEvento {
  /** Cambios de un reenvío (HU-055 CA3). */
  cambios?: string[];
  /** Aprobadores antes y después de una reasignación. */
  de?: string[];
  a?: string[];
  /** El titular, cuando decidió su delegado (HU-059 CA3). */
  enNombreDe?: string;
  /** Lo que vio quien decidió (D-24). */
  visto?: Contenido & { estado: EstadoSolicitud };
}

export interface Adjunto {
  id: string;
  solicitudId: string;
  requisito: string | null;
  nombre: string;
  tipo: string;
  tamano: number;
  clave: string;
  sha256: string;
  analisis: 'Pendiente' | 'Limpio' | 'Infectado';
  intentos: number;
  sensible: boolean;
  autorId: string;
  fechaCreacion: Date;
  /** Formó parte de un envío. */
  enviado: boolean;
  retiradoEn: Date | null;
}

const igual = (a: unknown, b: unknown): boolean => estable(a) === estable(b);

/** JSON con las claves ordenadas, para comparar sin depender del orden. */
export function estable(valor: unknown): string {
  return JSON.stringify(valor, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)))
      : v,
  );
}

/** HU-067: los valores anterior y nuevo de lo que cambió. */
export function cambiosDeContenido(
  campos: Campo[],
  antes: Contenido,
  despues: Contenido,
): { campo: string; antes: string | null; despues: string | null }[] {
  const ver = (valor: unknown): string | null => {
    if (valor === null || valor === undefined || valor === '') return null;
    if (typeof valor === 'string') return valor;
    const { monto, moneda, tipoCambio } = valor as Partial<Record<string, string>>;
    if (monto && moneda) {
      return tipoCambio
        ? `${moneda} ${monto} (tipo de cambio ${tipoCambio})`
        : `${moneda} ${monto}`;
    }
    return estable(valor);
  };
  const pares = [
    { campo: 'Asunto', antes: ver(antes.asunto), despues: ver(despues.asunto) },
    ...campos.map((c) => ({
      campo: c.etiqueta,
      antes: ver(antes.valores[c.id]),
      despues: ver(despues.valores[c.id]),
    })),
    { campo: 'Adjuntos', antes: ver(antes.adjuntos), despues: ver(despues.adjuntos) },
  ];
  return pares.filter((p) => p.antes !== p.despues);
}

/** HU-055 CA2 y CA3: qué cambió respecto de lo enviado; vacío si nada cambió. */
export function cambiosDe(campos: Campo[], antes: Contenido, despues: Contenido): string[] {
  const cambios: string[] = [];
  if (antes.asunto !== despues.asunto) cambios.push('Asunto');
  for (const campo of campos) {
    if (!igual(antes.valores[campo.id] ?? null, despues.valores[campo.id] ?? null)) {
      cambios.push(campo.etiqueta);
    }
  }
  const nuevos = despues.adjuntos.some((id) => !antes.adjuntos.includes(id));
  const retirados = antes.adjuntos.some((id) => !despues.adjuntos.includes(id));
  if (nuevos || retirados) cambios.push('Adjuntos');
  return cambios;
}
