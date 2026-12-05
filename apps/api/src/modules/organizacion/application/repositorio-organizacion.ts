import type { Transaccion } from '../../../shared/base-de-datos';

export interface Area {
  id: string;
  nombre: string;
  padreId: string | null;
  jefeId: string | null;
  activa: boolean;
  version: number;
}

export interface Cargo {
  id: string;
  nombre: string;
  superiorId: string | null;
  activo: boolean;
  version: number;
}

export interface Persona {
  id: string;
  nombres: string;
  apellidos: string;
  areaId: string | null;
  cargoId: string | null;
  fechaCreacion: Date;
  version: number;
  /** HU-073: sus datos personales ya se suprimieron. */
  anonimizadoEn: Date | null;
}

export interface AlertaOrganizacion {
  id: string;
  usuarioId: string;
  pendientes: string[];
  motivo: string;
  fechaCreacion: Date;
  resueltaEn: Date | null;
}

export type DatosArea = Pick<Area, 'nombre' | 'padreId' | 'jefeId' | 'activa'>;
export type DatosCargo = Pick<Cargo, 'nombre' | 'superiorId' | 'activo'>;
export type DatosPersona = Pick<Persona, 'nombres' | 'apellidos' | 'areaId' | 'cargoId'>;

/** 'duplicado' señala un nombre ya usado en el mismo nivel. */
export type Guardado = 'ok' | 'version' | 'duplicado';

export abstract class RepositorioOrganizacion {
  /** Serializa los cambios de jerarquía: dos movimientos simultáneos no cierran un ciclo. */
  abstract bloquearJerarquia(trx: Transaccion, empresaId: string): Promise<void>;

  abstract areas(trx: Transaccion): Promise<Area[]>;
  abstract insertarArea(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosArea,
    actorId: string,
  ): Promise<boolean>;
  abstract actualizarArea(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosArea,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado>;

  abstract cargos(trx: Transaccion): Promise<Cargo[]>;
  abstract insertarCargo(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosCargo,
    actorId: string,
  ): Promise<boolean>;
  abstract actualizarCargo(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosCargo,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado>;

  abstract personas(trx: Transaccion, ids?: string[]): Promise<Persona[]>;
  abstract persona(trx: Transaccion, id: string): Promise<Persona | null>;
  abstract anonimizarPersona(trx: Transaccion, id: string, ahora: Date): Promise<void>;
  abstract insertarPersona(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosPersona,
    actorId: string,
  ): Promise<void>;
  abstract actualizarPersona(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosPersona,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;

  abstract alertas(trx: Transaccion): Promise<AlertaOrganizacion[]>;
  abstract insertarAlerta(
    trx: Transaccion,
    empresaId: string,
    alerta: Pick<AlertaOrganizacion, 'usuarioId' | 'pendientes' | 'motivo' | 'fechaCreacion'>,
  ): Promise<void>;
  abstract resolverAlerta(
    trx: Transaccion,
    id: string,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
}
