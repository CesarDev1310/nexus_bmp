import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccesoDenegado, ErrorApi, NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import { AutenticacionService } from '../application/autenticacion.service';
import type { SesionValidada } from '../application/puertos';
import { COOKIE_ACCESO, leerCookie } from './cookies';
import { AMBITO, type Ambito, ES_PUBLICO, PERMITE_SIN_MFA, SIN_ACTIVIDAD } from './decoradores';

@Injectable()
export class SesionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly autenticacion: AutenticacionService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const destinos = [contexto.getHandler(), contexto.getClass()];
    const marca = <T>(clave: string) => this.reflector.getAllAndOverride<T>(clave, destinos);
    if (marca<boolean>(ES_PUBLICO)) return true;

    const peticion = contexto.switchToHttp().getRequest<Peticion>();
    const token = leerCookie(peticion, COOKIE_ACCESO);
    if (!token) throw new NoAutenticado();

    const sesion = await this.autenticacion.validar(token, !marca<boolean>(SIN_ACTIVIDAD));
    peticion.sesion = sesion;
    this.exigirAmbito(sesion, marca<Ambito>(AMBITO) ?? 'empresa');
    if (sesion.mfaPendiente && !marca<boolean>(PERMITE_SIN_MFA)) {
      throw new ErrorApi(403, 'MFA_PENDIENTE', 'Configure su segundo factor para continuar.');
    }
    return true;
  }

  /** El Superadministrador no accede a datos operativos y viceversa (sección 3). */
  private exigirAmbito(sesion: SesionValidada, ambito: Ambito): void {
    const esPlataforma = sesion.empresaId === null;
    if (ambito !== 'comun' && (ambito === 'plataforma') !== esPlataforma) {
      throw new AccesoDenegado(ambito === 'plataforma' ? 'plataforma' : 'datos_de_empresa');
    }
  }
}
