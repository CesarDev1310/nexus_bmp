import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import { AutenticacionService } from '../application/autenticacion.service';
import { COOKIE_ACCESO, leerCookie } from './cookies';
import { ES_PUBLICO, SIN_ACTIVIDAD } from './decoradores';

@Injectable()
export class SesionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly autenticacion: AutenticacionService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const destinos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ES_PUBLICO, destinos)) return true;

    const peticion = contexto.switchToHttp().getRequest<Peticion>();
    const token = leerCookie(peticion, COOKIE_ACCESO);
    if (!token) throw new NoAutenticado();

    const pasiva = this.reflector.getAllAndOverride<boolean>(SIN_ACTIVIDAD, destinos);
    peticion.sesion = await this.autenticacion.validar(token, !pasiva);
    return true;
  }
}
