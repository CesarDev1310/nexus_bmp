import type { Transaccion } from '../../../shared/base-de-datos';
import type { EstadoCuenta } from '../domain/politica';

export interface Cuenta {
  usuarioId: string;
  /** Nulo: Superadministrador. */
  empresaId: string | null;
  passwordHash: string | null;
  estado: EstadoCuenta;
  bloqueadoHasta: Date | null;
  mfaActivo: boolean;
}

export interface CuentaDetallada extends Cuenta {
  mfaObligatorio: boolean;
  correo: string;
  /** Solo en cuentas de plataforma; en las demás viven en `usuario`. */
  nombres: string | null;
  apellidos: string | null;
}

export interface SesionValidada {
  sesionId: string;
  usuarioId: string;
  empresaId: string | null;
  ultimaActividad: Date;
  expiraEn: Date;
  /** Su rol exige segundo factor y aún no lo configuró (HU-053 CA1). */
  mfaPendiente: boolean;
}

/** Sesión de un usuario de empresa: la que reciben los controladores de negocio. */
export type SesionEmpresa = SesionValidada & { empresaId: string };

export interface ReferenciaSesion {
  sesionId: string;
  usuarioId: string;
  empresaId: string | null;
}

export type Rotacion =
  { resultado: 'invalido' } | ({ resultado: 'ok' | 'reutilizado' } & ReferenciaSesion);

export interface Perfil {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
}

export type TipoToken = 'recuperacion' | 'invitacion' | 'desafio_mfa';

export interface Titular {
  usuarioId: string;
  empresaId: string | null;
}

export interface Factor {
  secretoCifrado: Buffer;
  activo: boolean;
}

/** Estado de acceso de una cuenta de empresa. */
export interface EstadoAcceso {
  usuarioId: string;
  correo: string;
  estado: EstadoCuenta;
  bloqueadoHasta: Date | null;
  mfaActivo: boolean;
  mfaObligatorio: boolean;
  tienePassword: boolean;
}

export interface Superadministrador {
  id: string;
  correo: string;
  nombres: string;
  apellidos: string;
  estado: EstadoCuenta;
  mfaActivo: boolean;
}

export type Instalacion =
  | { resultado: 'creada' | 'reemitir'; usuarioId: string }
  | { resultado: 'existente' | 'en_curso' | 'otro_correo'; usuarioId: null };

export type CambioSuperadmin = 'ok' | 'no_encontrado' | 'transicion' | 'minimo';

export interface DatosPersona {
  correo: string;
  nombres: string;
  apellidos: string;
}

export abstract class RepositorioIdentidad {
  abstract buscarCuenta(trx: Transaccion, correo: string): Promise<Cuenta | null>;
  abstract cuentaPorId(trx: Transaccion, usuarioId: string): Promise<CuentaDetallada | null>;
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
  abstract revocarSesiones(
    trx: Transaccion,
    usuarioId: string,
    ahora: Date,
    motivo: string,
    excepto?: string,
  ): Promise<void>;
  abstract revocarSesionesEmpresa(trx: Transaccion, ahora: Date, motivo: string): Promise<void>;
  abstract consumirCupo(
    trx: Transaccion,
    clave: string,
    ahora: Date,
    limite: number,
  ): Promise<boolean>;
  /** Nombre y correo de un usuario de la empresa en contexto o de plataforma. */
  abstract perfil(trx: Transaccion, usuarioId: string): Promise<Perfil>;

  abstract emitirToken(
    trx: Transaccion,
    usuarioId: string,
    tipo: TipoToken,
    hash: Buffer,
    ahora: Date,
    duracionSeg: number,
  ): Promise<void>;
  abstract verToken(
    trx: Transaccion,
    hash: Buffer,
    tipo: TipoToken,
    ahora: Date,
  ): Promise<Titular | null>;
  abstract consumirToken(
    trx: Transaccion,
    hash: Buffer,
    tipo: TipoToken,
    ahora: Date,
  ): Promise<Titular | null>;

  abstract establecerPassword(trx: Transaccion, usuarioId: string, hash: string): Promise<void>;
  abstract activarCuenta(trx: Transaccion, usuarioId: string, hash: string): Promise<boolean>;

  abstract factor(trx: Transaccion, usuarioId: string): Promise<Factor | null>;
  abstract prepararFactor(
    trx: Transaccion,
    usuarioId: string,
    secretoCifrado: Buffer,
    ahora: Date,
  ): Promise<boolean>;
  abstract activarFactor(
    trx: Transaccion,
    usuarioId: string,
    paso: number,
    ahora: Date,
    codigos: Buffer[],
  ): Promise<boolean>;
  abstract usarPaso(trx: Transaccion, usuarioId: string, paso: number): Promise<boolean>;
  abstract usarCodigo(
    trx: Transaccion,
    usuarioId: string,
    hash: Buffer,
    ahora: Date,
  ): Promise<boolean>;
  abstract eliminarFactor(trx: Transaccion, usuarioId: string): Promise<void>;

  /** Falso si el correo ya existe en cualquier empresa (D-06). */
  abstract crearCuentaInvitada(
    trx: Transaccion,
    usuarioId: string,
    correo: string,
  ): Promise<boolean>;
  abstract cuentasEmpresa(trx: Transaccion): Promise<EstadoAcceso[]>;
  abstract anonimizar(trx: Transaccion, usuarioId: string): Promise<void>;
  abstract cambiarEstado(
    trx: Transaccion,
    usuarioId: string,
    estado: EstadoCuenta,
  ): Promise<boolean>;
  abstract cambiarMfaObligatorio(
    trx: Transaccion,
    usuarioId: string,
    valor: boolean,
  ): Promise<void>;

  abstract instalarSuperadmin(trx: Transaccion, datos: DatosPersona): Promise<Instalacion>;
  /** Nulo si el correo ya está en uso. */
  abstract crearSuperadmin(trx: Transaccion, datos: DatosPersona): Promise<string | null>;
  abstract listarSuperadmins(trx: Transaccion): Promise<Superadministrador[]>;
  abstract estadoSuperadmin(
    trx: Transaccion,
    usuarioId: string,
    estado: EstadoCuenta,
    ahora: Date,
  ): Promise<CambioSuperadmin>;
  abstract registrarRecuperacion(
    trx: Transaccion,
    datos: { usuarioId: string; operaciones: string; seguridad: string; motivo: string },
    ahora: Date,
  ): Promise<string>;
}

export abstract class Contrasenas {
  abstract hashear(password: string): Promise<string>;
  /** Con `hash` nulo consume el mismo tiempo y devuelve false. */
  abstract verificar(hash: string | null, password: string): Promise<boolean>;
}
