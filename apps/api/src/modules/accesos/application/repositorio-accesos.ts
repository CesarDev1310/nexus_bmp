import type { Transaccion } from '../../../shared/base-de-datos';
import type { Concesiones, RolBase, RolPredefinido } from '../domain/permisos';

export interface Rol extends RolBase {
  version: number;
  usuarios: number;
}

export interface DatosRol extends Concesiones {
  nombre: string;
}

export abstract class RepositorioAccesos {
  abstract crearPredefinidos(
    trx: Transaccion,
    empresaId: string,
    roles: readonly RolPredefinido[],
  ): Promise<void>;

  abstract roles(trx: Transaccion): Promise<Rol[]>;

  abstract rol(trx: Transaccion, id: string): Promise<Rol | null>;

  /** Devuelven false si el nombre ya existe en la empresa. */
  abstract insertarRol(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosRol,
    actorId: string,
  ): Promise<boolean>;

  abstract actualizarRol(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosRol,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'>;

  abstract eliminarRol(trx: Transaccion, id: string): Promise<void>;

  /** Roles asignados por usuario; sin `usuarioIds`, los de toda la empresa. */
  abstract asignaciones(trx: Transaccion, usuarioIds?: string[]): Promise<Map<string, RolBase[]>>;

  abstract reemplazarRoles(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    rolIds: string[],
  ): Promise<void>;

  /** Serializa los cambios que pueden dejar a la empresa sin administrador. */
  abstract bloquearAdministracion(trx: Transaccion, empresaId: string): Promise<void>;
}
