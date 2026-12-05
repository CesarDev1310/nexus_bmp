import type { Transaccion } from '../../../shared/base-de-datos';
import type { EstadoTarea, Prioridad } from '../domain/tarea';

export const ENTIDADES_DE_TAREA = ['solicitud', 'orden'] as const;
export type EntidadDeTarea = (typeof ENTIDADES_DE_TAREA)[number];

export interface Tarea {
  id: string;
  titulo: string;
  descripcion: string;
  prioridad: Prioridad;
  /** `AAAA-MM-DD`. */
  fechaLimite: string;
  responsableId: string | null;
  areaId: string | null;
  estado: EstadoTarea;
  entidadTipo: EntidadDeTarea | null;
  entidadId: string | null;
  completadaEn: Date | null;
  creadoPor: string;
  fechaCreacion: Date;
  version: number;
}

export interface TareaPorAvisar {
  id: string;
  titulo: string;
  fechaLimite: string;
  responsableId: string;
  avisadaPorVencer: string | null;
  avisadaVencida: string | null;
}

export interface Comentario {
  id: string;
  autorId: string;
  texto: string;
  fecha: Date;
}

export interface VisibilidadTareas {
  usuarioId: string;
  todaLaEmpresa: boolean;
  /** Áreas que alcanza y quienes las integran. */
  areas: string[];
  personas: string[];
  /** Sus integrantes ven las tareas del área que nadie ha tomado. */
  areaPropia: string | null;
}

export const VISTAS_TAREA = ['pendientes', 'vencidas', 'completadas'] as const;

export interface FiltroTareas {
  buscar?: string;
  vista?: (typeof VISTAS_TAREA)[number];
  estado?: EstadoTarea;
  prioridad?: Prioridad;
  responsableId?: string;
  areaId?: string;
  /** Periodo por fecha límite. */
  desde?: string;
  hasta?: string;
}

/** El filtro con lo que solo el servicio sabe. */
export interface ConsultaTareas extends FiltroTareas {
  hoy: string;
  /** Integrantes del área filtrada. */
  personasDelArea: string[];
}

export abstract class RepositorioTareas {
  abstract insertar(trx: Transaccion, empresaId: string, tarea: Tarea): Promise<void>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Tarea | null>;
  /** Guarda lo que puede cambiar y sube la versión. */
  abstract actualizar(trx: Transaccion, tarea: Tarea, actorId: string, ahora: Date): Promise<void>;
  abstract listar(
    trx: Transaccion,
    visibilidad: VisibilidadTareas,
    consulta: ConsultaTareas,
    limite: number,
    desplazamiento: number,
  ): Promise<Tarea[]>;
  abstract contar(
    trx: Transaccion,
    visibilidad: VisibilidadTareas,
    consulta: ConsultaTareas,
  ): Promise<number>;
  abstract comentarios(trx: Transaccion, tareaId: string): Promise<Comentario[]>;
  abstract comentar(
    trx: Transaccion,
    empresaId: string,
    tareaId: string,
    comentario: Comentario,
  ): Promise<void>;
  /** Sección 2.2, procesos abiertos; con un área, solo las suyas. */
  abstract contarAbiertas(trx: Transaccion, areaId?: string): Promise<number>;
  abstract abiertasDe(trx: Transaccion, responsableId: string): Promise<string[]>;
  /** Abiertas, con responsable y que vencen ese día o antes. */
  abstract porAvisar(trx: Transaccion, hoy: string): Promise<TareaPorAvisar[]>;
  abstract abiertasConPlazo(
    trx: Transaccion,
  ): Promise<{ id: string; titulo: string; fechaLimite: string }[]>;
  abstract marcarAvisada(
    trx: Transaccion,
    id: string,
    aviso: 'por_vencer' | 'vencida',
    clave: string,
  ): Promise<void>;
  /** HU-073: lo que la persona escribió. */
  abstract escritoPor(
    trx: Transaccion,
    usuarioId: string,
  ): Promise<{ tarea: string; tipo: string; texto: string; fecha: Date }[]>;
}
