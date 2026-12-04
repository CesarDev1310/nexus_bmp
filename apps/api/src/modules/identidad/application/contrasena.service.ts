import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import { ErrorApi, ErrorValidacion } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService, type Accion } from '../../auditoria';
import { COMPROMETIDAS_BASE, motivoDeContrasenaInvalida } from '../domain/contrasena';
import { POLITICA } from '../domain/politica';
import { Avisos } from './avisos';
import { Intentos } from './intentos.service';
import {
  Contrasenas,
  type CuentaDetallada,
  RepositorioIdentidad,
  type SesionValidada,
  type TipoToken,
} from './puertos';
import { claveLimite, hashToken, nuevoToken } from './tokens';

function listaComprometidas(): Set<string> {
  const archivo = process.env.PASSWORDS_COMPROMETIDAS_ARCHIVO;
  const adicionales =
    archivo && existsSync(archivo) ? readFileSync(archivo, 'utf8').split(/\r?\n/) : [];
  return new Set([...COMPROMETIDAS_BASE, ...adicionales].map((p) => p.toLowerCase()));
}

function enlaceInvalido(): ErrorApi {
  return new ErrorApi(422, 'ENLACE_INVALIDO', 'El enlace venció o ya se usó.', 'token');
}

/** Recuperación, cambio y definición de contraseña (HU-052, HU-054 CA2). */
@Injectable()
export class ContrasenaService {
  private readonly comprometidas = listaComprometidas();

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly contrasenas: Contrasenas,
    private readonly auditoria: AuditoriaService,
    private readonly intentos: Intentos,
    private readonly avisos: Avisos,
  ) {}

  /** Responde igual exista o no la cuenta (HU-052 CA2). */
  async solicitarRecuperacion(correo: string, origen: OrigenPeticion): Promise<void> {
    const ip = origen.ip ?? '';
    await this.limitarPorIp(ip);
    await this.intentos.consumirCupo(
      claveLimite('recuperacion', correo.toLowerCase(), ip),
      POLITICA.limiteAutenticacionCuentaIp,
    );
    const encontrada = await this.db.sinEmpresa((trx) =>
      this.repositorio.buscarCuenta(trx, correo),
    );
    if (encontrada?.estado !== 'Activo') return;

    await this.db.enAmbito(encontrada.empresaId, async (trx) => {
      const cuenta = (await this.repositorio.cuentaPorId(
        trx,
        encontrada.usuarioId,
      )) as CuentaDetallada;
      const token = nuevoToken();
      await this.repositorio.emitirToken(
        trx,
        cuenta.usuarioId,
        'recuperacion',
        hashToken(token),
        this.reloj.ahora(),
        POLITICA.recuperacionSeg,
      );
      await this.avisos.recuperacion(trx, cuenta, token);
      await this.auditar(trx, cuenta, 'cuenta.recuperacion_solicitada', origen);
    });
  }

  async restablecer(token: string, password: string, origen: OrigenPeticion): Promise<void> {
    await this.limitarPorIp(origen.ip ?? '');
    const cuenta = await this.titularDe(token, 'recuperacion');
    this.exigirValida(password, 'password');
    const hash = await this.contrasenas.hashear(password);

    await this.db.enAmbito(cuenta.empresaId, async (trx) => {
      const ahora = this.reloj.ahora();
      const consumido = await this.repositorio.consumirToken(
        trx,
        hashToken(token),
        'recuperacion',
        ahora,
      );
      if (!consumido) throw enlaceInvalido();
      await this.repositorio.establecerPassword(trx, cuenta.usuarioId, hash);
      await this.repositorio.revocarSesiones(trx, cuenta.usuarioId, ahora, 'restablecimiento');
      await this.avisos.contrasenaCambiada(trx, cuenta, ahora);
      await this.auditar(trx, cuenta, 'cuenta.contrasena_restablecida', origen);
    });
  }

  /** Acepta una invitación: define la contraseña y activa la cuenta (HU-054 CA2). */
  async activar(token: string, password: string, origen: OrigenPeticion): Promise<void> {
    await this.limitarPorIp(origen.ip ?? '');
    const cuenta = await this.titularDe(token, 'invitacion');
    this.exigirValida(password, 'password');
    const hash = await this.contrasenas.hashear(password);

    await this.db.enAmbito(cuenta.empresaId, async (trx) => {
      const consumido = await this.repositorio.consumirToken(
        trx,
        hashToken(token),
        'invitacion',
        this.reloj.ahora(),
      );
      if (!consumido || !(await this.repositorio.activarCuenta(trx, cuenta.usuarioId, hash))) {
        throw enlaceInvalido();
      }
      await this.auditar(trx, cuenta, 'cuenta.activacion', origen);
    });
  }

  /** Cambio con la contraseña actual; cierra las demás sesiones (HU-052 CA3 y CA4). */
  async cambiar(
    sesion: SesionValidada,
    actual: string,
    nueva: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    const cuenta = (await this.db.sinEmpresa((trx) =>
      this.repositorio.cuentaPorId(trx, sesion.usuarioId),
    )) as CuentaDetallada;
    const bloqueada = cuenta.bloqueadoHasta !== null && this.reloj.ahora() < cuenta.bloqueadoHasta;
    const correcta = await this.contrasenas.verificar(cuenta.passwordHash, actual);

    if (bloqueada || !correcta) {
      if (!bloqueada) {
        await this.db.enAmbito(cuenta.empresaId, (trx) => this.intentos.fallo(trx, cuenta, origen));
      }
      throw new ErrorValidacion('La contraseña actual no es correcta.', 'actual');
    }
    this.exigirValida(nueva, 'nueva');
    const hash = await this.contrasenas.hashear(nueva);

    await this.db.enAmbito(cuenta.empresaId, async (trx) => {
      const ahora = this.reloj.ahora();
      await this.repositorio.establecerPassword(trx, cuenta.usuarioId, hash);
      await this.repositorio.revocarSesiones(
        trx,
        cuenta.usuarioId,
        ahora,
        'cambio_contrasena',
        sesion.sesionId,
      );
      await this.avisos.contrasenaCambiada(trx, cuenta, ahora);
      await this.auditar(trx, cuenta, 'cuenta.contrasena_cambiada', origen);
    });
  }

  /** Contraseña que nadie conoce: obliga a pasar por un enlace de recuperación. */
  hashInutilizable(): Promise<string> {
    return this.contrasenas.hashear(randomBytes(48).toString('base64url'));
  }

  private exigirValida(password: string, campo: string): void {
    const motivo = motivoDeContrasenaInvalida(password, this.comprometidas);
    if (motivo) throw new ErrorValidacion(motivo, campo);
  }

  private async titularDe(token: string, tipo: TipoToken): Promise<CuentaDetallada> {
    return this.db.sinEmpresa(async (trx) => {
      const titular = await this.repositorio.verToken(
        trx,
        hashToken(token),
        tipo,
        this.reloj.ahora(),
      );
      const cuenta = titular ? await this.repositorio.cuentaPorId(trx, titular.usuarioId) : null;
      if (!cuenta) throw enlaceInvalido();
      return cuenta;
    });
  }

  private auditar(
    trx: Parameters<AuditoriaService['registrar']>[0],
    cuenta: CuentaDetallada,
    accion: Accion,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      cuenta.empresaId,
      {
        usuarioId: cuenta.usuarioId,
        accion,
        entidad: 'usuario',
        entidadId: cuenta.usuarioId,
        resultado: 'exito',
      },
      origen,
    );
  }

  private limitarPorIp(ip: string): Promise<void> {
    return this.intentos.consumirCupo(claveLimite('ip', ip), POLITICA.limiteAutenticacionIp);
  }
}
