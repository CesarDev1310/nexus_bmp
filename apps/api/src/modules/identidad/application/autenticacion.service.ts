import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import { DemasiadasPeticiones, NoAutenticado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService, type EventoAuditoria } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { motivoDeRechazo, POLITICA, type Rechazo, vigenciaSesion } from '../domain/politica';
import { Contrasenas, type Perfil, RepositorioIdentidad, type SesionValidada } from './puertos';
import { claveLimite, hashToken, nuevoToken } from './tokens';

export interface Tokens {
  acceso: string;
  refresco: string;
}

export interface VistaSesion {
  usuario: Perfil;
  empresa: { id: string; nombreComercial: string };
  expiraEnSegundos: number;
  limitadaPorDuracionMaxima: boolean;
}

const CREDENCIALES_INVALIDAS: Rechazo = {
  codigo: 'CREDENCIALES_INVALIDAS',
  mensaje: 'Correo o contraseña incorrectos.',
};

function intentoDeSesion(
  usuarioId: string | null,
  resultado: EventoAuditoria['resultado'],
  sesionId: string | null = null,
): EventoAuditoria {
  return { usuarioId, accion: 'sesion.inicio', entidad: 'sesion', entidadId: sesionId, resultado };
}

@Injectable()
export class AutenticacionService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly contrasenas: Contrasenas,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
  ) {}

  async iniciarSesion(
    correo: string,
    password: string,
    origen: OrigenPeticion,
  ): Promise<{ tokens: Tokens; vista: VistaSesion }> {
    const ip = origen.ip ?? '';
    await this.limitarPorIp(ip);
    await this.consumirCupo(
      claveLimite('cuenta-ip', correo.toLowerCase(), ip),
      POLITICA.limiteAutenticacionCuentaIp,
    );

    const cuenta = await this.db.sinEmpresa((trx) => this.repositorio.buscarCuenta(trx, correo));
    const passwordCorrecta = await this.contrasenas.verificar(
      cuenta?.passwordHash ?? null,
      password,
    );
    const ahora = this.reloj.ahora();

    if (!cuenta) {
      await this.auditoria.registrarAparte(null, intentoDeSesion(null, 'fallo'), origen);
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    // Durante el bloqueo la respuesta es la misma con clave correcta o errónea, para no
    // confirmar la contraseña a quien está probando.
    if (cuenta.bloqueadoHasta && ahora < cuenta.bloqueadoHasta) {
      await this.auditoria.registrarAparte(
        cuenta.empresaId,
        intentoDeSesion(cuenta.usuarioId, 'denegado'),
        origen,
      );
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    if (!passwordCorrecta) {
      await this.db.enEmpresa(cuenta.empresaId, async (trx) => {
        const bloqueada = await this.repositorio.registrarFallo(trx, cuenta.usuarioId, ahora);
        await this.auditoria.registrar(
          trx,
          cuenta.empresaId,
          intentoDeSesion(cuenta.usuarioId, 'fallo'),
          origen,
        );
        if (bloqueada) {
          await this.auditoria.registrar(
            trx,
            cuenta.empresaId,
            {
              usuarioId: cuenta.usuarioId,
              accion: 'cuenta.bloqueo',
              entidad: 'usuario',
              entidadId: cuenta.usuarioId,
              resultado: 'exito',
            },
            origen,
          );
          // El aviso por correo al titular llega con HU-079.
        }
      });
      throw this.rechazo(CREDENCIALES_INVALIDAS);
    }

    const tokens: Tokens = { acceso: nuevoToken(), refresco: nuevoToken() };
    const sesionId = randomUUID();

    // El rechazo se devuelve y se lanza fuera: lanzar dentro revertiría su auditoría.
    type Ingreso = { rechazo: Rechazo } | { vista: VistaSesion };
    const resultado = await this.db.enEmpresa(cuenta.empresaId, async (trx): Promise<Ingreso> => {
      const empresa = await this.empresas.buscar(trx, cuenta.empresaId);
      const motivo = motivoDeRechazo(cuenta.estado, empresa?.estado === 'Activa');
      const entra =
        !motivo && (await this.repositorio.registrarExito(trx, cuenta.usuarioId, ahora));

      if (!empresa || !entra) {
        await this.auditoria.registrar(
          trx,
          cuenta.empresaId,
          intentoDeSesion(cuenta.usuarioId, 'denegado'),
          origen,
        );
        return { rechazo: motivo ?? CREDENCIALES_INVALIDAS };
      }

      await this.repositorio.crearSesion(trx, {
        sesionId,
        usuarioId: cuenta.usuarioId,
        ahora,
        acceso: hashToken(tokens.acceso),
        refresco: hashToken(tokens.refresco),
      });
      await this.auditoria.registrar(
        trx,
        cuenta.empresaId,
        intentoDeSesion(cuenta.usuarioId, 'exito', sesionId),
        origen,
      );

      const vista: VistaSesion = {
        usuario: await this.repositorio.perfil(trx, cuenta.usuarioId),
        empresa: { id: empresa.id, nombreComercial: empresa.nombreComercial },
        ...vigenciaSesion(
          ahora,
          new Date(ahora.getTime() + POLITICA.duracionMaximaSeg * 1000),
          ahora,
        ),
      };
      return { vista };
    });

    if ('rechazo' in resultado) throw this.rechazo(resultado.rechazo);
    return { tokens, vista: resultado.vista };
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
    await this.consumirCupo(claveLimite('usuario', sesion.usuarioId), POLITICA.limiteUsuario);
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
    return this.db.enEmpresa(sesion.empresaId, async (trx) => {
      const empresa = await this.empresas.buscar(trx, sesion.empresaId);
      if (!empresa) throw new NoAutenticado();
      return {
        usuario: await this.repositorio.perfil(trx, sesion.usuarioId),
        empresa: { id: empresa.id, nombreComercial: empresa.nombreComercial },
        ...vigenciaSesion(sesion.ultimaActividad, sesion.expiraEn, this.reloj.ahora()),
      };
    });
  }

  private async exigirEmpresaActiva(empresaId: string): Promise<void> {
    const empresa = await this.db.enEmpresa(empresaId, (trx) =>
      this.empresas.buscar(trx, empresaId),
    );
    if (empresa?.estado !== 'Activa') throw new NoAutenticado();
  }

  private limitarPorIp(ip: string): Promise<void> {
    return this.consumirCupo(claveLimite('ip', ip), POLITICA.limiteAutenticacionIp);
  }

  private async consumirCupo(clave: string, limite: number): Promise<void> {
    const permitido = await this.db.sinEmpresa((trx) =>
      this.repositorio.consumirCupo(trx, clave, this.reloj.ahora(), limite),
    );
    if (!permitido) throw new DemasiadasPeticiones();
  }

  private rechazo(motivo: Rechazo): NoAutenticado {
    return new NoAutenticado(motivo.codigo, motivo.mensaje);
  }
}
