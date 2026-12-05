export const ESTADOS = [
  'Borrador',
  'En revisión',
  'Observada',
  'Aprobada',
  'Rechazada',
  'Cancelada',
  'Cerrada',
] as const;
export type Estado = (typeof ESTADOS)[number];

export type TipoCampo =
  | 'texto'
  | 'texto_largo'
  | 'numero'
  | 'importe'
  | 'fecha'
  | 'lista'
  | 'casilla'
  // Solo en los formularios de la plataforma (compra y gasto).
  | 'lineas'
  | 'centro_costo'
  | 'categoria_gasto'
  | 'area'
  | 'gastos';

export interface CampoFormulario {
  id: string;
  etiqueta: string;
  tipo: TipoCampo;
  ayuda?: string | null;
  obligatorio: boolean;
  minimo?: number | string | null;
  maximo?: number | string | null;
  opciones?: string[] | null;
  principal?: boolean | null;
}

export interface AdjuntoRequerido {
  id: string;
  nombre: string;
  obligatorio: boolean;
}

export interface Etapa {
  tipo: 'usuario' | 'rol' | 'jefe_area' | 'jefe_superior';
  usuarioId?: string | null;
  rolId?: string | null;
  ambito?: 'area' | 'empresa' | null;
  plazoHoras?: number | null;
  plazoDias?: number | null;
}

/** HU-060. */
export interface Ruta {
  nombre: string;
  areaIds: string[];
  importeDesde: string | null;
  importeHasta: string | null;
  etapas: Etapa[];
}

export interface TipoSolicitud {
  id: string;
  /** Los que trae la plataforma tienen formulario fijo. */
  sistema: 'compra' | 'gasto' | 'rendicion' | null;
  nombre: string;
  activo: boolean;
  version: number;
  conFlujo: boolean;
  campos: CampoFormulario[];
  adjuntos: AdjuntoRequerido[];
  etapas: Etapa[] | null;
  rutas: Ruta[] | null;
}

export interface Importe {
  monto: string;
  moneda: string;
  tipoCambio: string;
}

export interface Referencia {
  id: string;
  nombre: string;
}

export interface ElementoSolicitud {
  id: string;
  codigo: string | null;
  asunto: string;
  tipo: Referencia;
  estado: Estado;
  solicitante: Referencia;
  area: Referencia | null;
  importe: string | null;
  moneda: string | null;
  fechaCreacion: string;
  fechaEnvio: string | null;
  aprobadores: Referencia[];
  venceEn: string | null;
  vencida: boolean;
}

export interface Adjunto {
  id: string;
  requisito: string | null;
  nombre: string;
  tipo: string;
  tamano: number;
  analisis: 'Pendiente' | 'Limpio' | 'Infectado';
  sensible: boolean;
  fechaCreacion: string;
  retiradoEn: string | null;
}

export interface Evento {
  tipo: string;
  usuario: Referencia | null;
  fecha: string;
  ronda: number;
  etapa: number | null;
  comentario: string | null;
  enNombreDe: Referencia | null;
  cambios: string[];
  de: Referencia[];
  a: Referencia[];
}

export interface Acciones {
  editar: boolean;
  enviar: boolean;
  reenviar: boolean;
  cancelar: boolean;
  decidir: boolean;
  anular: boolean;
  reasignar: boolean;
  cerrar: boolean;
  modificarCerrada: boolean;
}

export interface Solicitud {
  id: string;
  codigo: string | null;
  asunto: string;
  tipo: Referencia;
  estado: Estado;
  solicitante: Referencia;
  area: Referencia | null;
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  fechaCreacion: string;
  fechaEnvio: string | null;
  version: number;
  valores: Record<string, unknown>;
  formulario: { campos: CampoFormulario[]; adjuntos: AdjuntoRequerido[] };
  adjuntos: Adjunto[];
  etapa: {
    numero: number;
    total: number;
    aprobadores: Referencia[];
    delegaciones: { delegado: Referencia; titular: Referencia }[];
    venceEn: string | null;
    vencida: boolean;
    sinAprobador: boolean;
  } | null;
  eventos: Evento[];
  acciones: Acciones;
  soloLectura: boolean;
}

export const identificador = (prefijo: string): string =>
  `${prefijo}-${crypto.randomUUID().slice(0, 8)}`;
