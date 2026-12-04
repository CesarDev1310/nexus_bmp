import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { NoAutenticado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService, type EventoAuditoria } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { motivoDeRechazo, POLITICA, type Rechazo, vigenciaSesion } from '../domain/politica';
import { pasoValido } from '../domain/totp';
import { Intentos } from './intentos.service';
import {
  Contrasenas,
  type Cuenta,
  type CuentaDetallada,
  type Perfil,
  RepositorioIdentidad,
  type SesionValidada,
} from './puertos';
import { claveLimite, descifrarSecreto, hashCodigo, hashToken, nuevoToken } from './tokens';

export interface Tokens {
  acceso: string;
  refresco: string;
}

export interface VistaSesion {
  usuario: Perfil;
  /** Nulo para el Superadministrador. */
  empresa: { id: string; nombreComercial: string } | null;
  expiraEnSegundos: number;
  limitadaPorDuracionMaxima: boolean;
  esPlataforma: boolean;
  mfaPendiente: boolean;
}

export type Ingreso = { tokens: Tokens; vista: VistaSesion } | { desafio: string };

const CREDENCIALES_INVALIDAS: Rechazo = {
  codigo: 'CREDENCIALES_INVALIDAS',
  mensaje: 'Correo o contraseña incorrectos.',
};
const CODIGO_INVALIDO: Rechazo = {
  codigo: 'CODIGO_INVALIDO',
  mensaje: 'El código no es válido o ya se usó.',
};
const DESAFIO_VENCIDO: Rechazo = {
  codigo: 'DESAFIO_VENCIDO',
  mensaje: 'La verificación venció. Vuelva a ingresar su contraseña.',
};

function intentoDeSesion(
  usuarioId: string | null,
  resultado: EventoAuditoria['resultado'],
  sesionId: string | null = null,
): EventoAuditoria {
  return { usuarioId, accion: 'sesion.inicio', entidad: 'sesion', entidadId: sesionId, resultado };
}

// El rechazo se devuelve y se lanza fuera: lanzar dentro revertiría su auditoría.
type Resultado = { rechazo: Rechazo } | Ingreso;

@Injectable()
export class AutenticacionService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly contrasenas: Contrasenas,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
    private readonly intentos: Intentos,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  async iniciarSesion(correo: string, password: string, origen: OrigenPeticion): Promise<Ingreso> {
    const ip = origen.ip ?? '';
    await this.limitarPorIp(ip);
    await this.intentos.consumirCupo(
      claveLimite('cuenta-ip', correo.toLowerCase(), ip),
      POLITICA.limiteAutenticacionCuentaIp,
    );

    const cuenta = await this.db.sinEmpresa((trx) => this.repositorio.buscarCuenta(trx, correo));
    const passwordCorrecta = await this.contrasenas.verificar(
      cuenta?.passwordHash ?? null,
      password,
    );

    if (!cuenta) {
      await this.auditoria.registrarAparte(null, intentoDeSesion(null, 'fallo'), origen);
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    // Durante el bloqueo la respuesta es la misma con clave correcta o errónea, para no
    // confirmar la contraseña a quien está probando.
    if (await this.bloqueadaTemporalmente(cuenta, origen)) {
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    const resultado = await this.db.enAmbito(cuenta.empresaId, async (trx): Promise<Resultado> => {
      if (!passwordCorrecta) {
        await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'fallo'), origen);
        await this.intentos.fallo(trx, await this.destinatario(trx, cuenta.usuarioId), origen);
        return { rechazo: CREDENCIALES_INVALIDAS };
      }

      const motivo = motivoDeRechazo(cuenta.estado, await this.empresaActiva(trx, cuenta));
      if (motivo) {
        await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'denegado'), origen);
        return { rechazo: motivo };
      }

      // Con segundo factor, la contraseña sola no abre sesión ni reinicia el contador.
      if (cuenta.mfaActivo) {
        const desafio = nuevoToken();
        await this.repositorio.emitirToken(
          trx,
          cuenta.usuarioId,
          'desafio_mfa',
          hashToken(desafio),
          this.reloj.ahora(),
          POLITICA.desafioMfaSeg,
        );
        return { desafio };
      }
      return this.abrirSesion(trx, cuenta, origen);
    });

    if ('rechazo' in resultado) throw this.rechazo(resultado.rechazo);
    return resultado;
  }

  /** Segundo paso del ingreso (HU-053). Los fallos cuentan para el bloqueo (CA3). */
  async verificarSegundoFactor(
    desafio: string,
    codigo: string,
    origen: OrigenPeticion,
  ): Promise<{ tokens: Tokens; vista: VistaSesion }> {
    const ip = origen.ip ?? '';
    await this.limitarPorIp(ip);
    const hash = hashToken(desafio);
    const titular = await this.db.sinEmpresa((trx) =>
      this.repositorio.verToken(trx, hash, 'desafio_mfa', this.reloj.ahora()),
    );
    if (!titular) throw this.rechazo(DESAFIO_VENCIDO);
    await this.intentos.consumirCupo(
      claveLimite('mfa', titular.usuarioId, ip),
      POLITICA.limiteAutenticacionCuentaIp,
    );

    const cuenta = await this.db.sinEmpresa((trx) =>
      this.repositorio.cuentaPorId(trx, titular.usuarioId),
    );
    if (!cuenta) throw this.rechazo(DESAFIO_VENCIDO);
    if (await this.bloqueadaTemporalmente(cuenta, origen)) {
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    const resultado = await this.db.enAmbito(cuenta.empresaId, async (trx): Promise<Resultado> => {
      const motivo = motivoDeRechazo(cuenta.estado, await this.empresaActiva(trx, cuenta));
      if (motivo) {
        await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'denegado'), origen);
        return { rechazo: motivo };
      }
      if (!(await this.codigoCorrecto(trx, cuenta.usuarioId, codigo))) {
        await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'fallo'), origen);
        await this.intentos.fallo(trx, cuenta, origen);
        return { rechazo: CODIGO_INVALIDO };
      }
      const consumido = await this.repositorio.consumirToken(
        trx,
        hash,
        'desafio_mfa',
        this.reloj.ahora(),
      );
      if (!consumido) return { rechazo: DESAFIO_VENCIDO };
      return this.abrirSesion(trx, cuenta, origen);
    });

    if ('rechazo' in resultado) throw this.rechazo(resultado.rechazo);
    if (!('tokens' in resultado)) throw this.rechazo(DESAFIO_VENCIDO);
    return resultado;
  }

  /** Rota el token de refresco. No cuenta como actividad (D-07). */
  async renovar(refresco: string | undefined, origen: OrigenPeticion): Promise<Tokens> {
    await this.limitarPorIp(origen.ip ?? '');
    if (!refresco) throw new NoAutenticado();

    const tokens: Tokens = { acceso: nuevoToken(), refresco: nuevoToken() };
    const rotacion = await this.db.sinEmpresa((trx) =>
      this.repositorio.rotarRefresco(
        trx,
        hashToken(refresco),
        this.reloj.ahora(),
        hashToken(tokens.acceso),
        hashToken(tokens.refresco),
      ),
    );

    if (rotacion.resultado === 'reutilizado') {
      // Aparte a propósito: si fallara la auditoría, la revocación debe mantenerse.
      await this.auditoria.registrarAparte(
        rotacion.empresaId,
        {
          usuarioId: rotacion.usuarioId,
          accion: 'sesion.reutilizacion_token',
          entidad: 'sesion',
          entidadId: rotacion.sesionId,
          resultado: 'denegado',
        },
        origen,
      );
    }
    if (rotacion.resultado !== 'ok') throw new NoAutenticado();
    await this.exigirEmpresaActiva(rotacion.empresaId);
    return tokens;
  }

  /** Valida el token de acceso de una petición y aplica el límite por usuario. */
  async validar(acceso: string, esActividad: boolean): Promise<SesionValidada> {
    const sesion = await this.db.sinEmpresa((trx) =>
      this.repositorio.validarAcceso(trx, hashToken(acceso), this.reloj.ahora(), esActividad),
    );
    if (!sesion) throw new NoAutenticado();
    await this.exigirEmpresaActiva(sesion.empresaId);
    await this.intentos.consumirCupo(
      claveLimite('usuario', sesion.usuarioId),
      POLITICA.limiteUsuario,
    );
    return sesion;
  }

  async cerrarSesion(
    acceso: string | undefined,
    refresco: string | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.limitarPorIp(origen.ip ?? '');
    const cerrada = await this.db.sinEmpresa((trx) =>
      this.repositorio.cerrarSesion(
        trx,
        acceso ? hashToken(acceso) : null,
        refresco ? hashToken(refresco) : null,
        this.reloj.ahora(),
      ),
    );
    if (!cerrada) return;
    // Aparte a propósito: un fallo de auditoría no debe dejar la sesión abierta.
    await this.auditoria.registrarAparte(
      cerrada.empresaId,
      {
        usuarioId: cerrada.usuarioId,
        accion: 'sesion.cierre',
        entidad: 'sesion',
        entidadId: cerrada.sesionId,
        resultado: 'exito',
      },
      origen,
    );
  }

  async verSesion(sesion: SesionValidada): Promise<VistaSesion> {
    return this.db.enAmbito(sesion.empresaId, async (trx) => ({
      ...(await this.identidadDe(trx, sesion.usuarioId, sesion.empresaId)),
      mfaPendiente: sesion.mfaPendiente,
      ...vigenciaSesion(sesion.ultimaActividad, sesion.expiraEn, this.reloj.ahora()),
    }));
  }

  private async identidadDe(trx: Transaccion, usuarioId: string, empresaId: string | null) {
    const empresa = empresaId ? await this.empresas.buscar(trx, empresaId) : null;
    if (empresaId && !empresa) throw new NoAutenticado();
    return {
      usuario: await this.repositorio.perfil(trx, usuarioId),
      empresa: empresa ? { id: empresa.id, nombreComercial: empresa.nombreComercial } : null,
      esPlataforma: empresaId === null,
    };
  }

  private async abrirSesion(
    trx: Transaccion,
    cuenta: Cuenta,
    origen: OrigenPeticion,
  ): Promise<Resultado> {
    const ahora = this.reloj.ahora();
    if (!(await this.repositorio.registrarExito(trx, cuenta.usuarioId, ahora))) {
      await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'denegado'), origen);
      return { rechazo: CREDENCIALES_INVALIDAS };
    }
    const tokens: Tokens = { acceso: nuevoToken(), refresco: nuevoToken() };
    const sesionId = randomUUID();
    await this.repositorio.crearSesion(trx, {
      sesionId,
      usuarioId: cuenta.usuarioId,
      ahora,
      acceso: hashToken(tokens.acceso),
      refresco: hashToken(tokens.refresco),
    });
    await this.auditar(trx, cuenta, intentoDeSesion(cuenta.usuarioId, 'exito', sesionId), origen);

    const detalle = (await this.repositorio.cuentaPorId(trx, cuenta.usuarioId)) as CuentaDetallada;
    const vista: VistaSesion = {
      ...(await this.identidadDe(trx, cuenta.usuarioId, cuenta.empresaId)),
      mfaPendiente: detalle.mfaObligatorio && !detalle.mfaActivo,
      ...vigenciaSesion(
        ahora,
        new Date(ahora.getTime() + POLITICA.duracionMaximaSeg * 1000),
        ahora,
      ),
    };
    return { tokens, vista };
  }

  /** Un código TOTP vigente y no usado, o un código de recuperación. */
  private async codigoCorrecto(
    trx: Transaccion,
    usuarioId: string,
    codigo: string,
  ): Promise<boolean> {
    const ahora = this.reloj.ahora();
    if (!/^\d{6}$/.test(codigo)) {
      return this.repositorio.usarCodigo(trx, usuarioId, hashCodigo(codigo), ahora);
    }
    const factor = await this.repositorio.factor(trx, usuarioId);
    if (!factor?.activo) return false;
    const secreto = descifrarSecreto(factor.secretoCifrado, this.configuracion.claveCifrado);
    const paso = pasoValido(secreto, codigo, ahora);
    return paso !== null && this.repositorio.usarPaso(trx, usuarioId, paso);
  }

  private async bloqueadaTemporalmente(cuenta: Cuenta, origen: OrigenPeticion): Promise<boolean> {
    if (!cuenta.bloqueadoHasta || this.reloj.ahora() >= cuenta.bloqueadoHasta) return false;
    await this.auditoria.registrarAparte(
      cuenta.empresaId,
      intentoDeSesion(cuenta.usuarioId, 'denegado'),
      origen,
    );
    return true;
  }

  private async destinatario(trx: Transaccion, usuarioId: string): Promise<CuentaDetallada> {
    return (await this.repositorio.cuentaPorId(trx, usuarioId)) as CuentaDetallada;
  }

  private auditar(
    trx: Transaccion,
    cuenta: Cuenta,
    evento: EventoAuditoria,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(trx, cuenta.empresaId, evento, origen);
  }

  private async empresaActiva(trx: Transaccion, cuenta: Cuenta): Promise<boolean> {
    if (!cuenta.empresaId) return true;
    return (await this.empresas.buscar(trx, cuenta.empresaId))?.estado === 'Activa';
  }

  private async exigirEmpresaActiva(empresaId: string | null): Promise<void> {
    if (!empresaId) return;
    const empresa = await this.db.enEmpresa(empresaId, (trx) =>
      this.empresas.buscar(trx, empresaId),
    );
    if (empresa?.estado !== 'Activa') throw new NoAutenticado();
  }

  private limitarPorIp(ip: string): Promise<void> {
    return this.intentos.consumirCupo(claveLimite('ip', ip), POLITICA.limiteAutenticacionIp);
  }

  private rechazo(motivo: Rechazo): NoAutenticado {
    return new NoAutenticado(motivo.codigo, motivo.mensaje);
  }
}
