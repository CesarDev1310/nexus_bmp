import type { Transaccion } from '../../../shared/base-de-datos';
import type { EstadoCuenta } from '../domain/politica';

export interface Cuenta {
  usuarioId: string;
  empresaId: string;
  passwordHash: string | null;
  estado: EstadoCuenta;
  bloqueadoHasta: Date | null;
}

export interface SesionValidada {
  sesionId: string;
  usuarioId: string;
  empresaId: string;
  ultimaActividad: Date;
  expiraEn: Date;
}

export interface ReferenciaSesion {
  sesionId: string;
  usuarioId: string;
  empresaId: string;
}

export type Rotacion =
  { resultado: 'invalido' } | ({ resultado: 'ok' | 'reutilizado' } & ReferenciaSesion);

export interface Perfil {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
}

export abstract class RepositorioIdentidad {
  abstract buscarCuenta(trx: Transaccion, correo: string): Promise<Cuenta | null>;
  abstract registrarFallo(trx: Transaccion, usuarioId: string, ahora: Date): Promise<boolean>;
  abstract registrarExito(trx: Transaccion, usuarioId: string, ahora: Date): Promise<boolean>;
  abstract crearSesion(
    trx: Transaccion,
    datos: { sesionId: string; usuarioId: string; ahora: Date; acceso: Buffer; refresco: Buffer },
  ): Promise<void>;
  abstract validarAcceso(
    trx: Transaccion,
    acceso: Buffer,
    ahora: Date,
    esActividad: boolean,
  ): Promise<SesionValidada | null>;
  abstract rotarRefresco(
    trx: Transaccion,
    refresco: Buffer,
    ahora: Date,
    nuevoAcceso: Buffer,
    nuevoRefresco: Buffer,
  ): Promise<Rotacion>;
  abstract cerrarSesion(
    trx: Transaccion,
    acceso: Buffer | null,
    refresco: Buffer | null,
    ahora: Date,
  ): Promise<ReferenciaSesion | null>;
  abstract consumirCupo(
    trx: Transaccion,
    clave: string,
    ahora: Date,
    limite: number,
  ): Promise<boolean>;
  abstract perfil(trx: Transaccion, usuarioId: string): Promise<Perfil>;
}

export abstract class Contrasenas {
  abstract hashear(password: string): Promise<string>;
  /** Con `hash` nulo consume el mismo tiempo y devuelve false. */
  abstract verificar(hash: string | null, password: string): Promise<boolean>;
}
