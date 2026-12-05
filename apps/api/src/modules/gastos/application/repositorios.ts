import type { Transaccion } from '../../../shared/base-de-datos';
import type { DatosGasto, EstadoGasto } from '../domain/gasto';
import type { EstadoPresupuesto } from '../domain/presupuesto';

export interface Gasto extends DatosGasto {
  /** El mismo de la solicitud que lo tramita. */
  id: string;
  codigo: string | null;
  asunto: string;
  solicitanteId: string;
  areaSolicitanteId: string | null;
  estado: EstadoGasto;
  fechaCreacion: Date;
  fechaModificacion: Date;
  /** La de la solicitud. */
  version: number;
}

export interface VisibilidadGastos {
  usuarioId: string;
  todaLaEmpresa: boolean;
  areas: string[];
}

export interface FiltroGastos {
  buscar?: string;
  estado?: EstadoGasto;
  /** Periodo por fecha del gasto. */
  desde?: string;
  hasta?: string;
  areaId?: string;
  categoriaId?: string;
  centroCostoId?: string;
  /** Quien lo registró. */
  responsableId?: string;
}

export interface Sumas {
  total: string;
  porMes: { clave: string; total: string }[];
  porArea: { clave: string | null; total: string }[];
  porCategoria: { clave: string | null; total: string }[];
}

export type Duplicado = Pick<Gasto, 'id' | 'codigo' | 'estado' | 'fecha'>;

export abstract class RepositorioGastos {
  abstract guardar(trx: Transaccion, gasto: Gasto): Promise<void>;
  abstract buscar(trx: Transaccion, id: string): Promise<Gasto | null>;
  abstract listar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: FiltroGastos,
    limite: number,
    desplazamiento: number,
  ): Promise<Gasto[]>;
  abstract contar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: FiltroGastos,
  ): Promise<number>;
  /** HU-015: solo los Aprobados cuentan como ejecutados (HU-062 CA3). */
  abstract sumar(
    trx: Transaccion,
    visibilidad: VisibilidadGastos,
    filtro: Pick<FiltroGastos, 'desde' | 'hasta' | 'areaId'>,
  ): Promise<Sumas>;
  /** HU-031 CA3: otros no anulados con el mismo proveedor, comprobante e importe. */
  abstract duplicados(trx: Transaccion, gasto: Gasto): Promise<Duplicado[]>;
  abstract contarEnEstados(trx: Transaccion, estados: readonly EstadoGasto[]): Promise<number>;
}

export type ClaseCatalogo = 'tipo' | 'categoria';

export interface ElementoCatalogo {
  id: string;
  clase: ClaseCatalogo;
  nombre: string;
  /** El tipo al que pertenece una categoría. */
  tipoId: string | null;
  activo: boolean;
  version: number;
}

export type DatosCatalogo = Pick<ElementoCatalogo, 'nombre' | 'tipoId' | 'activo'>;

export abstract class RepositorioCatalogoGasto {
  abstract listar(trx: Transaccion): Promise<ElementoCatalogo[]>;
  abstract buscar(trx: Transaccion, id: string): Promise<ElementoCatalogo | null>;
  /** Devuelve false si el nombre ya existe en su clase. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    clase: ClaseCatalogo,
    datos: DatosCatalogo,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosCatalogo,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'>;
}

export interface Vinculo {
  rendicionId: string;
  gastoId: string;
}

/** Qué gastos tiene cada rendición. Solo los vínculos activos retienen un gasto (HU-032). */
export abstract class RepositorioRendiciones {
  abstract activosDe(trx: Transaccion, rendicionId: string): Promise<string[]>;
  /** Por gasto, la rendición vigente que lo retiene y su código. */
  abstract vigentes(
    trx: Transaccion,
    gastoIds: string[],
  ): Promise<Map<string, { id: string; codigo: string | null; asunto: string }>>;
  abstract enlazar(trx: Transaccion, empresaId: string, vinculo: Vinculo): Promise<void>;
  abstract quitar(trx: Transaccion, vinculo: Vinculo): Promise<void>;
  /** Se conserva como historia, sin retener ya el gasto. */
  abstract soltar(trx: Transaccion, rendicionId: string): Promise<void>;
  /** CA2: ¿otra rendición vigente tiene un gasto no anulado con ese comprobante? */
  abstract comprobanteEnUso(
    trx: Transaccion,
    proveedor: string,
    numero: string,
    gastoId: string,
    rendicionId: string,
  ): Promise<boolean>;
  /** Los gastos de una rendición, incluidos los de una rechazada o anulada. */
  abstract gastosDe(trx: Transaccion, rendicionId: string): Promise<string[]>;
  /** Suma en moneda base de sus gastos no anulados. */
  abstract total(trx: Transaccion, rendicionId: string): Promise<string>;
  /** Borradores de una persona que ninguna otra rendición retiene. */
  abstract rendibles(
    trx: Transaccion,
    usuarioId: string,
    rendicionId: string | null,
  ): Promise<Gasto[]>;
  abstract contarAbiertas(trx: Transaccion): Promise<number>;
}

export interface Presupuesto {
  id: string;
  /** `2026` o `2026-12`. */
  periodo: string;
  areaId: string;
  categoriaId: string;
  monto: string;
  estado: EstadoPresupuesto;
  alertados: number[];
  creadoPor: string;
  aprobadoPor: string | null;
  aprobadoEn: Date | null;
  version: number;
}

export interface FiltroPresupuestos {
  periodo?: string;
  areaId?: string;
  categoriaId?: string;
  estado?: EstadoPresupuesto;
}

export interface EventoPresupuesto {
  accion: 'creacion' | 'modificacion' | 'aprobacion' | 'reemplazo';
  monto: string;
  usuarioId: string;
  fecha: Date;
}

export abstract class RepositorioPresupuestos {
  /** `areas` null es sin restricción. */
  abstract listar(
    trx: Transaccion,
    filtro: FiltroPresupuestos,
    areas: string[] | null,
  ): Promise<Presupuesto[]>;
  abstract buscar(trx: Transaccion, id: string, bloquear?: boolean): Promise<Presupuesto | null>;
  /** El vigente o el borrador de un periodo, área y categoría. */
  abstract deClave(
    trx: Transaccion,
    clave: Pick<Presupuesto, 'periodo' | 'areaId' | 'categoriaId'>,
    estado: EstadoPresupuesto,
  ): Promise<Presupuesto | null>;
  /** Devuelve false si ya hay uno en ese estado para la misma clave. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    presupuesto: Presupuesto,
    ahora: Date,
  ): Promise<boolean>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    cambios: Partial<Pick<Presupuesto, 'monto' | 'estado' | 'aprobadoPor' | 'aprobadoEn'>>,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract marcarAlertados(trx: Transaccion, id: string, umbrales: number[]): Promise<void>;
  abstract anotar(
    trx: Transaccion,
    empresaId: string,
    presupuestoId: string,
    evento: EventoPresupuesto,
  ): Promise<void>;
  abstract historial(trx: Transaccion, presupuestoId: string): Promise<EventoPresupuesto[]>;
  /** CA2: solo los gastos Aprobados, en moneda base. */
  abstract ejecutado(
    trx: Transaccion,
    clave: Pick<Presupuesto, 'periodo' | 'areaId' | 'categoriaId'>,
  ): Promise<string>;
  abstract umbrales(trx: Transaccion): Promise<number[]>;
  abstract guardarUmbrales(trx: Transaccion, empresaId: string, umbrales: number[]): Promise<void>;
}
