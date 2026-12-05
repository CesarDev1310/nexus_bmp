import type { Transaccion } from '../../../shared/base-de-datos';
import type { ConsultaPaginada } from '../../../shared/paginacion';
import type { Calendario, Feriado } from '../domain/calendario';
import type {
  DatosEmpresa,
  Empresa,
  EstadoEmpresa,
  Modulo,
  Parametros,
  ResumenEmpresa,
} from '../domain/empresa';

export interface CambiosEmpresa extends Partial<DatosEmpresa>, Partial<Parametros> {
  estado?: EstadoEmpresa;
  pausadaDesde?: Date | null;
  modulos?: Modulo[];
  logoClave?: string;
  logoTipo?: string;
  contactoCambiadoEn?: Date;
  desactivadaEn?: Date | null;
  diasLaborables?: number[];
}

export interface EmpresaRegistrada {
  id: string;
  estado: EstadoEmpresa;
  desactivadaEn: Date | null;
  depuradaEn: Date | null;
}

export abstract class RepositorioEmpresas {
  /** Empresa de la transacción actual; RLS impide ver cualquier otra. */
  abstract buscar(trx: Transaccion, empresaId: string): Promise<ResumenEmpresa | null>;

  /** `bloquear` serializa los cambios simultáneos sobre la empresa. */
  abstract detalle(
    trx: Transaccion,
    empresaId: string,
    bloquear?: boolean,
  ): Promise<Empresa | null>;

  /** HU-078: días laborables, feriados y zona horaria. */
  abstract calendario(trx: Transaccion, empresaId: string): Promise<Calendario>;
  abstract reemplazarFeriados(
    trx: Transaccion,
    empresaId: string,
    feriados: Feriado[],
  ): Promise<void>;

  /** Para los trabajos en segundo plano. Requiere una transacción de plataforma. */
  abstract ids(trx: Transaccion): Promise<EmpresaRegistrada[]>;

  /** Requiere una transacción de plataforma. */
  abstract listar(
    trx: Transaccion,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Empresa[]; total: number }>;

  /** Devuelve false si el identificador tributario ya existe en el país. */
  abstract crear(
    trx: Transaccion,
    id: string,
    datos: DatosEmpresa,
    actorId: string,
  ): Promise<boolean>;

  /**
   * Aplica los cambios si la versión coincide. 'duplicado' señala un identificador tributario
   * ya registrado en el país.
   */
  abstract actualizar(
    trx: Transaccion,
    empresaId: string,
    version: number,
    cambios: CambiosEmpresa,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'>;
}
