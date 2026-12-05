import type { Transaccion } from '../../../shared/base-de-datos';
import type { Delegacion } from '../domain/delegacion';
import type { Flujo } from '../domain/flujo';
import type { EtapaMedida } from '../domain/indicadores';
import type {
  Adjunto,
  Sistema,
  EstadoSolicitud,
  Etapa,
  Evento,
  Formulario,
  Resultado,
  Solicitud,
  TipoSolicitud,
} from '../domain/solicitud';

export type Guardado = 'ok' | 'version' | 'duplicado';

export type CambiosTipo = Partial<
  Pick<TipoSolicitud, 'nombre' | 'activo' | 'versionActual' | 'flujoActual'>
>;

export abstract class RepositorioTipos {
  abstract listar(trx: Transaccion): Promise<TipoSolicitud[]>;
  /** `bloquear` serializa las ediciones simultáneas. */
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<TipoSolicitud | null>;
  /** Devuelve false si el nombre ya existe. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    nombre: string,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  /** El formulario fijo de la plataforma. Devuelve false si el nombre o el tipo ya existen. */
  abstract insertarSistema(
    trx: Transaccion,
    empresaId: string,
    id: string,
    sistema: Sistema,
    nombre: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    cambios: CambiosTipo,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado>;
  abstract insertarFormulario(
    trx: Transaccion,
    empresaId: string,
    tipoId: string,
    numero: number,
    formulario: Formulario,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract formulario(trx: Transaccion, tipoId: string, numero: number): Promise<Formulario>;
  abstract insertarFlujo(
    trx: Transaccion,
    empresaId: string,
    tipoId: string,
    numero: number,
    flujo: Flujo,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract flujo(trx: Transaccion, tipoId: string, numero: number): Promise<Flujo>;
}

/** Qué solicitudes alcanza una persona por su rol, además de las propias. */
export interface Visibilidad {
  usuarioId: string;
  todaLaEmpresa: boolean;
  areas: string[];
}

export interface Filtro {
  /** Nulo: bandejas que no dependen del alcance. */
  visibilidad: Visibilidad | null;
  codigo?: string;
  buscar?: string;
  tipoId?: string;
  estado?: EstadoSolicitud;
  /** Fechas `AAAA-MM-DD` de creación, en la zona horaria de la empresa. */
  desde?: string;
  hasta?: string;
  zonaHoraria: string;
  areaId?: string;
  solicitanteId?: string;
  /** Con una etapa activa asignada a esta persona, o decidida por ella. */
  aprobadorId?: string;
  /** Con una etapa activa que esta persona debe decidir hoy. */
  pendienteDe?: string;
  /** Quienes delegaron en esa persona (HU-059). */
  titulares?: string[];
  /** En quién delegó esa persona: sus etapas pasan a quien la representa. */
  delegadoEn?: string;
  vencida?: boolean;
  sinAprobador?: boolean;
  ahora: Date;
}

export const ORDENES = ['reciente', 'antiguo', 'codigo', 'codigo_desc'] as const;
export type Orden = (typeof ORDENES)[number];

export interface Fila extends Solicitud {
  tipoNombre: string;
  /** De la etapa activa. */
  aprobadores: string[];
  venceEn: Date | null;
  vencida: boolean;
}

export interface Resumen {
  pendientes: number;
  observadas: number;
  aprobadas: number;
  rechazadas: number;
  /** Marca sobre las pendientes: no se suma al total. */
  vencidas: number;
  total: number;
}

export type CambiosSolicitud = Partial<Omit<Solicitud, 'id' | 'version' | 'fechaCreacion'>>;

export type CambiosEtapa = Partial<
  Pick<
    Etapa,
    | 'estado'
    | 'aprobadores'
    | 'asignados'
    | 'origen'
    | 'vencidaNotificadaEn'
    | 'decididoPor'
    | 'decididoEn'
    | 'venceEn'
  >
>;

export abstract class RepositorioSolicitudes {
  abstract insertar(trx: Transaccion, empresaId: string, solicitud: Solicitud): Promise<void>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Solicitud | null>;
  /** Aplica los cambios e incrementa la versión. Quien llama ya bloqueó la fila. */
  abstract actualizar(
    trx: Transaccion,
    solicitud: Solicitud,
    cambios: CambiosSolicitud,
    ahora: Date,
  ): Promise<Solicitud>;
  abstract siguienteCorrelativo(
    trx: Transaccion,
    empresaId: string,
    documento: string,
    anio: number,
  ): Promise<number>;

  abstract listar(
    trx: Transaccion,
    filtro: Filtro,
    orden: Orden,
    limite: number,
    desplazamiento: number,
  ): Promise<Fila[]>;
  abstract contar(trx: Transaccion, filtro: Filtro): Promise<number>;
  abstract resumen(trx: Transaccion, filtro: Filtro): Promise<Resumen>;

  abstract etapaActiva(trx: Transaccion, solicitudId: string): Promise<Etapa | null>;
  abstract etapas(trx: Transaccion, solicitudId: string): Promise<Etapa[]>;
  abstract etapasActivas(trx: Transaccion): Promise<Etapa[]>;
  abstract insertarEtapa(trx: Transaccion, empresaId: string, etapa: Etapa): Promise<void>;
  abstract actualizarEtapa(trx: Transaccion, id: string, cambios: CambiosEtapa): Promise<void>;
  /** Etapas activas fuera de plazo y aún sin avisar. */
  abstract etapasPorAvisar(trx: Transaccion, ahora: Date): Promise<Etapa[]>;
  /** Etapas activas cuyo plazo no había vencido en ese instante. */
  abstract etapasConPlazoDesde(trx: Transaccion, instante: Date): Promise<Etapa[]>;
  /** Suma a las etapas abiertas el tiempo que la empresa estuvo suspendida (HU-043 CA3). */
  abstract sumarPausa(trx: Transaccion, pausadaDesde: Date, ahora: Date): Promise<void>;
  /** Sin anuladas ni las de solicitudes canceladas. `areas` nulo es toda la empresa. */
  abstract etapasMedibles(
    trx: Transaccion,
    filtro: {
      desde?: string;
      hasta?: string;
      areaId?: string;
      tipoId?: string;
      zonaHoraria: string;
      areas: string[] | null;
    },
  ): Promise<EtapaMedida[]>;

  abstract anotar(
    trx: Transaccion,
    empresaId: string,
    solicitudId: string,
    evento: Evento,
  ): Promise<void>;
  abstract eventos(trx: Transaccion, solicitudId: string): Promise<Evento[]>;
  /** La última decisión de esa persona sobre la solicitud (D-24). */
  abstract ultimaDecision(
    trx: Transaccion,
    solicitudId: string,
    usuarioId: string,
  ): Promise<(Evento & { tipo: Resultado }) | null>;
  abstract fueAsignado(trx: Transaccion, solicitudId: string, usuarioId: string): Promise<boolean>;

  /**
   * Con `area`, solo las de ella. Un borrador todavía no tiene área propia: cuenta la de su
   * autor.
   */
  abstract contarAbiertas(
    trx: Transaccion,
    area?: { id: string; integrantes: string[] },
  ): Promise<number>;
  abstract hayImportes(trx: Transaccion): Promise<boolean>;
  /** HU-073 CA1: lo que la persona pidió y lo que escribió. */
  abstract escritoPor(
    trx: Transaccion,
    usuarioId: string,
  ): Promise<{ codigo: string | null; asunto: string; tipo: string; texto: string; fecha: Date }[]>;
}

export type CambiosAdjunto = Partial<
  Pick<Adjunto, 'analisis' | 'intentos' | 'sensible' | 'enviado' | 'retiradoEn'>
> & { proximoAnalisis?: Date };

export interface Enlace {
  adjuntoId: string;
  usuarioId: string;
  expiraEn: Date;
}

export abstract class RepositorioAdjuntos {
  abstract insertar(trx: Transaccion, empresaId: string, adjunto: Adjunto): Promise<void>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Adjunto | null>;
  /** Incluye los retirados y los infectados, del más antiguo al más reciente. */
  abstract deSolicitud(trx: Transaccion, solicitudId: string): Promise<Adjunto[]>;
  abstract actualizar(trx: Transaccion, id: string, cambios: CambiosAdjunto): Promise<void>;
  abstract eliminar(trx: Transaccion, id: string): Promise<void>;
  abstract marcarEnviados(trx: Transaccion, solicitudId: string): Promise<void>;
  /** Lo que ocupan los adjuntos de la empresa (HU-070). */
  abstract bytes(trx: Transaccion): Promise<number>;
  /** Reserva los pendientes de análisis hasta `reservaHasta` frente a otras instancias. */
  abstract reclamarPendientes(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Adjunto[]>;
  abstract resumenCola(trx: Transaccion): Promise<{ pendientes: number; fallidos: number }>;
  abstract guardarEnlace(
    trx: Transaccion,
    empresaId: string,
    hash: Buffer,
    enlace: Enlace,
    ahora: Date,
  ): Promise<void>;
  abstract buscarEnlace(trx: Transaccion, hash: Buffer): Promise<Enlace | null>;
}

export abstract class RepositorioDelegaciones {
  abstract insertar(trx: Transaccion, empresaId: string, delegacion: Delegacion): Promise<void>;
  abstract buscar(trx: Transaccion, id: string): Promise<Delegacion | null>;
  /** Donde la persona es titular o delegado, de la más reciente a la más antigua. */
  abstract de(trx: Transaccion, usuarioId: string): Promise<Delegacion[]>;
  /** Sin anular y sin terminar. */
  abstract abiertas(trx: Transaccion, hoy: string): Promise<Delegacion[]>;
  abstract vigentes(trx: Transaccion, hoy: string): Promise<Delegacion[]>;
  abstract anular(trx: Transaccion, id: string, ahora: Date): Promise<void>;
}
