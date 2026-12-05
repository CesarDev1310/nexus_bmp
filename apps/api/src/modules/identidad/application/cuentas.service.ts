import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { ErrorApi } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { type EstadoCuenta, POLITICA } from '../domain/politica';
import { Avisos } from './avisos';
import { MfaService } from './mfa.service';
import { type EstadoAcceso, RepositorioIdentidad } from './puertos';
import { hashToken, nuevoToken } from './tokens';

/**
 * Acceso de los usuarios de una empresa, para los módulos que los administran. Todo opera dentro
 * de la transacción con contexto de empresa que entrega quien llama, que además valida permisos
 * y transiciones.
 */
@Injectable()
export class CuentasService {
  constructor(
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly avisos: Avisos,
    private readonly mfa: MfaService,
  ) {}

  /** Crea la cuenta en estado Invitado y envía la invitación (HU-054 CA1, HU-008 CA2). */
  async invitar(
    trx: Transaccion,
    datos: { empresaId: string; usuarioId: string; correo: string },
  ): Promise<void> {
    if (!(await this.repositorio.crearCuentaInvitada(trx, datos.usuarioId, datos.correo))) {
      // No dice en qué empresa existe (HU-008 CA2).
      throw new ErrorApi(409, 'CORREO_EN_USO', 'Ese correo ya está registrado.', 'correo');
    }
    await this.enviarInvitacion(trx, datos);
  }

  /** Envía una invitación nueva; las anteriores dejan de servir. */
  async enviarInvitacion(
    trx: Transaccion,
    datos: { empresaId: string; usuarioId: string; correo: string },
  ): Promise<void> {
    const token = nuevoToken();
    await this.repositorio.emitirToken(
      trx,
      datos.usuarioId,
      'invitacion',
      hashToken(token),
      this.reloj.ahora(),
      POLITICA.invitacionSeg,
    );
    await this.avisos.invitacion(trx, datos, token);
  }

  /** Acceso de los usuarios de la empresa en contexto, por identificador. */
  async estados(trx: Transaccion): Promise<Map<string, EstadoAcceso>> {
    const cuentas = await this.repositorio.cuentasEmpresa(trx);
    return new Map(cuentas.map((cuenta) => [cuenta.usuarioId, cuenta]));
  }

  async cambiarEstado(trx: Transaccion, usuarioId: string, estado: EstadoCuenta): Promise<void> {
    await this.repositorio.cambiarEstado(trx, usuarioId, estado);
    if (estado === 'Inactivo' || estado === 'Bloqueado') {
      await this.revocarSesiones(trx, usuarioId, estado.toLowerCase());
    }
  }

  /** HU-073: la cuenta deja de identificar a la persona y no vuelve a usarse. */
  anonimizar(trx: Transaccion, usuarioId: string): Promise<void> {
    return this.repositorio.anonimizar(trx, usuarioId);
  }

  revocarSesiones(trx: Transaccion, usuarioId: string, motivo: string): Promise<void> {
    return this.repositorio.revocarSesiones(trx, usuarioId, this.reloj.ahora(), motivo);
  }

  revocarSesionesEmpresa(trx: Transaccion, motivo: string): Promise<void> {
    return this.repositorio.revocarSesionesEmpresa(trx, this.reloj.ahora(), motivo);
  }

  exigirSegundoFactor(trx: Transaccion, usuarioId: string, exigir: boolean): Promise<void> {
    return this.repositorio.cambiarMfaObligatorio(trx, usuarioId, exigir);
  }

  restablecerSegundoFactor(
    trx: Transaccion,
    objetivo: { usuarioId: string; empresaId: string },
    actorId: string,
    motivo: string | null,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.mfa.restablecer(trx, objetivo, actorId, motivo, origen);
  }
}
