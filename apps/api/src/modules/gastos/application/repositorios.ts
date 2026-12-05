import type { Transaccion } from '../../../shared/base-de-datos';
import type { DatosGasto, EstadoGasto } from '../domain/gasto';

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
    filtro: Pick<FiltroGastos, 'desde' | 'hasta'>,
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
