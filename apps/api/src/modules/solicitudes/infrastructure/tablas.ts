import type { Generated } from 'kysely';
import type { Valores, Campo, AdjuntoRequerido } from '../domain/campos';
import type { DefinicionEtapa, Origen } from '../domain/flujo';
import type {
  Adjunto,
  Contenido,
  DetalleEvento,
  EstadoEtapa,
  EstadoSolicitud,
  TipoEvento,
} from '../domain/solicitud';
import type { Exportacion } from '../application/repositorios';

/** Columnas jsonb: se escriben como texto y se leen ya convertidas. */
type Json<T> = import('kysely').ColumnType<T, string, string>;

export interface Tablas {
  tipo_solicitud: {
    id: string;
    empresa_id: string;
    nombre: string;
    activo: Generated<boolean>;
    version_actual: Generated<number>;
    flujo_actual: number | null;
    creado_por: string | null;
    fecha_creacion: Date;
    modificado_por: string | null;
    fecha_modificacion: Date | null;
    version: Generated<number>;
  };
  tipo_version: {
    empresa_id: string;
    tipo_id: string;
    numero: number;
    campos: Json<Campo[]>;
    adjuntos: Json<AdjuntoRequerido[]>;
    creado_por: string | null;
    fecha_creacion: Date;
  };
  flujo_version: {
    empresa_id: string;
    tipo_id: string;
    numero: number;
    etapas: Json<DefinicionEtapa[]>;
    creado_por: string | null;
    fecha_creacion: Date;
  };
  solicitud: {
    id: string;
    empresa_id: string;
    codigo: string | null;
    tipo_id: string;
    tipo_version: number | null;
    flujo_version: number | null;
    solicitante_id: string;
    area_id: string | null;
    estado: EstadoSolicitud;
    asunto: string;
    valores: Json<Valores>;
    importe: string | null;
    moneda: string | null;
    tipo_cambio: string | null;
    con_importes: boolean;
    ronda: number;
    etapa_actual: number | null;
    enviado: import('kysely').ColumnType<Contenido | null, string | null, string | null>;
    fecha_creacion: Date;
    fecha_envio: Date | null;
    fecha_actualizacion: Date;
    version: number;
  };
  etapa: {
    id: string;
    empresa_id: string;
    solicitud_id: string;
    ronda: number;
    numero: number;
    definicion: Json<DefinicionEtapa>;
    estado: EstadoEtapa;
    aprobadores: string[];
    asignados: string[];
    origen: Origen;
    inicio: Date;
    vence_en: Date | null;
    vencida_notificada_en: Date | null;
    decidido_por: string | null;
    decidido_en: Date | null;
  };
  solicitud_evento: {
    id: Generated<string>;
    empresa_id: string;
    solicitud_id: string;
    tipo: TipoEvento;
    usuario_id: string | null;
    fecha: Date;
    ronda: number;
    etapa: number | null;
    comentario: string | null;
    detalle: Json<DetalleEvento>;
  };
  adjunto: {
    id: string;
    empresa_id: string;
    solicitud_id: string;
    requisito: string | null;
    nombre: string;
    tipo: string;
    tamano: number;
    clave: string;
    sha256: string;
    analisis: Adjunto['analisis'];
    intentos: number;
    proximo_analisis: Date;
    sensible: boolean;
    autor_id: string;
    fecha_creacion: Date;
    enviado: boolean;
    retirado_en: Date | null;
  };
  enlace_descarga: {
    hash: Buffer;
    empresa_id: string;
    adjunto_id: string;
    usuario_id: string;
    expira_en: Date;
  };
  exportacion: {
    id: string;
    empresa_id: string;
    usuario_id: string;
    formato: Exportacion['formato'];
    filtro: Json<Record<string, unknown>>;
    estado: Exportacion['estado'];
    filas: number | null;
    clave: string | null;
    intentos: number;
    reservada_hasta: Date | null;
    fecha_creacion: Date;
  };
}
