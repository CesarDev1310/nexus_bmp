import { Inject, Injectable } from '@nestjs/common';
import { toDataURL } from 'qrcode';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { ErrorApi, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService } from '../../auditoria';
import { POLITICA } from '../domain/politica';
import { base32, nuevoSecreto, pasoValido, uriOtpauth } from '../domain/totp';
import { Avisos } from './avisos';
import { type CuentaDetallada, RepositorioIdentidad, type SesionValidada } from './puertos';
import { cifrarSecreto, descifrarSecreto, hashCodigo, nuevoCodigoRecuperacion } from './tokens';

export interface ConfiguracionMfa {
  secreto: string;
  uri: string;
  /** Imagen del código QR como data URL. */
  qr: string;
}

function yaActivo(): ErrorApi {
  return new ErrorApi(409, 'MFA_YA_ACTIVO', 'El segundo factor ya está activo.');
}

/** Segundo factor TOTP (HU-053). */
@Injectable()
export class MfaService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly auditoria: AuditoriaService,
    private readonly avisos: Avisos,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  async configurar(sesion: SesionValidada): Promise<ConfiguracionMfa> {
    const secreto = nuevoSecreto();
    const correo = await this.db.sinEmpresa(async (trx) => {
      const guardado = await this.repositorio.prepararFactor(
        trx,
        sesion.usuarioId,
        cifrarSecreto(secreto, this.configuracion.claveCifrado),
        this.reloj.ahora(),
      );
      if (!guardado) throw yaActivo();
      return ((await this.repositorio.cuentaPorId(trx, sesion.usuarioId)) as CuentaDetallada)
        .correo;
    });
    const uri = uriOtpauth(secreto, correo);
    return { secreto: base32(secreto), uri, qr: await toDataURL(uri) };
  }

  /** Confirma con un código y entrega los códigos de recuperación una sola vez (CA2). */
  async activar(sesion: SesionValidada, codigo: string, origen: OrigenPeticion): Promise<string[]> {
    const codigos = Array.from({ length: POLITICA.codigosRecuperacion }, nuevoCodigoRecuperacion);
    await this.db.enAmbito(sesion.empresaId, async (trx) => {
      const ahora = this.reloj.ahora();
      const factor = await this.repositorio.factor(trx, sesion.usuarioId);
      if (!factor) throw new ErrorApi(409, 'MFA_SIN_PREPARAR', 'Genere primero el código QR.');
      if (factor.activo) throw yaActivo();
      const secreto = descifrarSecreto(factor.secretoCifrado, this.configuracion.claveCifrado);
      const paso = pasoValido(secreto, codigo, ahora);
      if (paso === null) throw new ErrorValidacion('El código no es válido.', 'codigo');

      const activado = await this.repositorio.activarFactor(
        trx,
        sesion.usuarioId,
        paso,
        ahora,
        codigos.map(hashCodigo),
      );
      if (!activado) throw yaActivo();
      const cuenta = (await this.repositorio.cuentaPorId(trx, sesion.usuarioId)) as CuentaDetallada;
      await this.avisos.segundoFactor(trx, cuenta, 'activado', ahora);
      await this.auditoria.registrar(
        trx,
        sesion.empresaId,
        {
          usuarioId: sesion.usuarioId,
          accion: 'mfa.activacion',
          entidad: 'usuario',
          entidadId: sesion.usuarioId,
          resultado: 'exito',
        },
        origen,
      );
    });
    return codigos;
  }

  /**
   * Quita el factor de otra persona (CA4, CA5). Quien llama ya validó su autoridad y, con
   * contexto de empresa, que el usuario pertenece a ella.
   */
  async restablecer(
    trx: Transaccion,
    objetivo: { usuarioId: string; empresaId: string | null },
    actorId: string,
    motivo: string | null,
    origen: OrigenPeticion,
  ): Promise<void> {
    const cuenta = await this.repositorio.cuentaPorId(trx, objetivo.usuarioId);
    if (!cuenta || cuenta.empresaId !== objetivo.empresaId) {
      throw new RecursoNoEncontrado('usuario', objetivo.usuarioId);
    }
    const ahora = this.reloj.ahora();
    await this.repositorio.eliminarFactor(trx, cuenta.usuarioId);
    await this.repositorio.revocarSesiones(trx, cuenta.usuarioId, ahora, 'mfa_restablecido');
    await this.avisos.segundoFactor(trx, cuenta, 'restablecido', ahora);
    await this.auditoria.registrar(
      trx,
      objetivo.empresaId,
      {
        usuarioId: actorId,
        accion: 'mfa.restablecimiento',
        entidad: 'usuario',
        entidadId: cuenta.usuarioId,
        resultado: 'exito',
        detalle: { motivo },
      },
      origen,
    );
  }
}
