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
  'texto' | 'texto_largo' | 'numero' | 'importe' | 'fecha' | 'lista' | 'casilla';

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
}

export interface TipoSolicitud {
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
  conFlujo: boolean;
  campos: CampoFormulario[];
  adjuntos: AdjuntoRequerido[];
  etapas: Etapa[] | null;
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
