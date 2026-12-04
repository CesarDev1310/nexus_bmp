import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { ErrorApi, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { type EstadoCuenta, POLITICA } from '../domain/politica';
import { Avisos } from './avisos';
import { ContrasenaService } from './contrasena.service';
import { MfaService } from './mfa.service';
import {
  type CuentaDetallada,
  type DatosPersona,
  RepositorioIdentidad,
  type Superadministrador,
} from './puertos';
import { hashToken, nuevoToken } from './tokens';

export type ResultadoInstalacion =
  | { resultado: 'creada' | 'reemitida'; enlace: string }
  | { resultado: 'existente' | 'en_curso' | 'otro_correo' };

/** Cuentas de Superadministrador (HU-086, D-25). */
@Injectable()
export class SuperadminService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly auditoria: AuditoriaService,
    private readonly avisos: Avisos,
    private readonly contrasena: ContrasenaService,
    private readonly mfa: MfaService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  /** Comando de instalación: solo crea la primera cuenta o reemite su activación (CA1, CA2). */
  instalar(datos: DatosPersona, origen: OrigenPeticion): Promise<ResultadoInstalacion> {
    return this.db.sinEmpresa(async (trx) => {
      const instalacion = await this.repositorio.instalarSuperadmin(trx, datos);
      if (instalacion.usuarioId === null) return { resultado: instalacion.resultado };
      const token = await this.invitacion(trx, instalacion.usuarioId, datos.correo);
      await this.auditar(trx, null, 'plataforma.superadmin_creado', instalacion.usuarioId, origen);
      return {
        resultado: instalacion.resultado === 'creada' ? 'creada' : 'reemitida',
        enlace: `${this.configuracion.urlWeb}/activar#token=${token}`,
      };
    });
  }

  listar(): Promise<Superadministrador[]> {
    return this.db.sinEmpresa((trx) => this.repositorio.listarSuperadmins(trx));
  }

  /** Para la puesta en producción: exige dos activos (CA5). */
  async activos(): Promise<number> {
    return (await this.listar()).filter((s) => s.estado === 'Activo').length;
  }

  invitar(actorId: string, datos: DatosPersona, origen: OrigenPeticion): Promise<string> {
    return this.db.sinEmpresa(async (trx) => {
      const id = await this.repositorio.crearSuperadmin(trx, datos);
      if (!id) {
        throw new ErrorApi(409, 'CORREO_EN_USO', 'Ese correo ya está registrado.', 'correo');
      }
      await this.invitacion(trx, id, datos.correo);
      await this.auditar(trx, actorId, 'plataforma.superadmin_creado', id, origen);
      return id;
    });
  }

  async reenviarInvitacion(actorId: string, id: string, origen: OrigenPeticion): Promise<void> {
    await this.db.sinEmpresa(async (trx) => {
      const cuenta = await this.cuentaDePlataforma(trx, id);
      if (cuenta.estado !== 'Invitado') {
        throw new ErrorApi(409, 'ESTADO_NO_PERMITIDO', 'La cuenta ya está activada.');
      }
      await this.invitacion(trx, id, cuenta.correo);
      await this.auditar(trx, actorId, 'plataforma.superadmin_creado', id, origen);
    });
  }

  async cambiarEstado(
    actorId: string,
    id: string,
    estado: EstadoCuenta,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (actorId === id) {
      throw new ErrorApi(409, 'CUENTA_PROPIA', 'No puede aplicar esta acción a su propia cuenta.');
    }
    await this.db.sinEmpresa(async (trx) => {
      const resultado = await this.repositorio.estadoSuperadmin(
        trx,
        id,
        estado,
        this.reloj.ahora(),
      );
      if (resultado === 'no_encontrado') throw new RecursoNoEncontrado('superadministrador', id);
      if (resultado === 'transicion') {
        throw new ErrorApi(409, 'ESTADO_NO_PERMITIDO', 'La cuenta no admite ese cambio.');
      }
      if (resultado === 'minimo') {
        throw new ErrorApi(
          409,
          'MINIMO_SUPERADMINISTRADORES',
          'Deben quedar al menos dos Superadministradores activos.',
        );
      }
      await this.auditar(trx, actorId, 'plataforma.superadmin_estado', id, origen, {
        estado,
        motivo,
      });
    });
  }

  /** Invalida la contraseña de otro Superadministrador y le envía un enlace (CA6). */
  async restablecerContrasena(
    actorId: string,
    id: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirOtraCuenta(actorId, id);
    const hash = await this.contrasena.hashInutilizable();
    await this.db.sinEmpresa(async (trx) => {
      const cuenta = await this.cuentaDePlataforma(trx, id);
      await this.invalidarContrasena(trx, cuenta, hash);
      await this.auditar(trx, actorId, 'cuenta.contrasena_restablecida', id, origen, { motivo });
    });
  }

  async restablecerSegundoFactor(
    actorId: string,
    id: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirOtraCuenta(actorId, id);
    await this.db.sinEmpresa((trx) =>
      this.mfa.restablecer(trx, { usuarioId: id, empresaId: null }, actorId, motivo, origen),
    );
  }

  /**
   * Pérdida de todas las cuentas (CA7): se ejecuta desde el servidor con los responsables de
   * operaciones y de seguridad, y queda registrado con sus nombres.
   */
  async recuperar(
    datos: { correo: string; operaciones: string; seguridad: string; motivo: string },
    origen: OrigenPeticion,
  ): Promise<string> {
    const { operaciones, seguridad, motivo } = datos;
    if (!operaciones.trim() || !seguridad.trim() || !motivo.trim()) {
      throw new Error('Indique los dos responsables y el motivo.');
    }
    if (operaciones.trim().toLowerCase() === seguridad.trim().toLowerCase()) {
      throw new Error('Operaciones y seguridad deben ser dos personas distintas.');
    }
    const hash = await this.contrasena.hashInutilizable();
    return this.db.sinEmpresa(async (trx) => {
      const encontrada = await this.repositorio.buscarCuenta(trx, datos.correo);
      if (!encontrada || encontrada.empresaId !== null) {
        throw new Error('No existe un Superadministrador con ese correo.');
      }
      if (encontrada.estado !== 'Activo' && encontrada.estado !== 'Invitado') {
        await this.repositorio.estadoSuperadmin(
          trx,
          encontrada.usuarioId,
          'Activo',
          this.reloj.ahora(),
        );
      }
      const cuenta = await this.cuentaDePlataforma(trx, encontrada.usuarioId);
      await this.repositorio.eliminarFactor(trx, cuenta.usuarioId);
      const token = await this.invalidarContrasena(trx, cuenta, hash);
      const registro = await this.repositorio.registrarRecuperacion(
        trx,
        { usuarioId: cuenta.usuarioId, operaciones, seguridad, motivo },
        this.reloj.ahora(),
      );
      await this.auditar(trx, null, 'plataforma.recuperacion', registro, origen);
      const ruta = cuenta.estado === 'Invitado' ? 'activar' : 'restablecer';
      return `${this.configuracion.urlWeb}/${ruta}#token=${token}`;
    });
  }

  private async invalidarContrasena(
    trx: Transaccion,
    cuenta: CuentaDetallada,
    hash: string,
  ): Promise<string> {
    const ahora = this.reloj.ahora();
    await this.repositorio.revocarSesiones(trx, cuenta.usuarioId, ahora, 'restablecimiento');
    if (cuenta.estado === 'Invitado') {
      return this.invitacion(trx, cuenta.usuarioId, cuenta.correo);
    }
    await this.repositorio.establecerPassword(trx, cuenta.usuarioId, hash);
    const token = nuevoToken();
    await this.repositorio.emitirToken(
      trx,
      cuenta.usuarioId,
      'recuperacion',
      hashToken(token),
      ahora,
      POLITICA.recuperacionSeg,
    );
    await this.avisos.recuperacion(trx, cuenta, token);
    return token;
  }

  private async invitacion(trx: Transaccion, usuarioId: string, correo: string): Promise<string> {
    const token = nuevoToken();
    await this.repositorio.emitirToken(
      trx,
      usuarioId,
      'invitacion',
      hashToken(token),
      this.reloj.ahora(),
      POLITICA.invitacionSeg,
    );
    await this.avisos.invitacion(trx, { usuarioId, empresaId: null, correo }, token);
    return token;
  }

  private async cuentaDePlataforma(trx: Transaccion, id: string): Promise<CuentaDetallada> {
    const cuenta = await this.repositorio.cuentaPorId(trx, id);
    if (!cuenta || cuenta.empresaId !== null) {
      throw new RecursoNoEncontrado('superadministrador', id);
    }
    return cuenta;
  }

  private exigirOtraCuenta(actorId: string, id: string): void {
    if (actorId === id) {
      throw new ErrorApi(409, 'CUENTA_PROPIA', 'Debe hacerlo otro Superadministrador.');
    }
  }

  private auditar(
    trx: Transaccion,
    usuarioId: string | null,
    accion: Accion,
    entidadId: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      null,
      {
        usuarioId,
        accion,
        entidad: 'superadministrador',
        entidadId,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
