/**
 * Autenticación de la API pública: `Authorization: Bearer <clave>`. Comprueba, en orden,
 * identidad, límite por credencial y alcance, y deja la llamada anotada.
 */
import {
  type CallHandler,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { mergeMap, type Observable } from 'rxjs';
import { NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import type { ContextoAcceso } from '../../accesos';
import { Intentos, POLITICA } from '../../identidad';
import { BitacoraService } from '../application/bitacora.service';
import { CredencialesService } from '../application/credenciales.service';
import type { AlcanceApi } from '../domain/credencial';

const ALCANCE = 'alcanceDeLaApi';

/** El alcance que debe tener la credencial. */
export const Alcance = (alcance: AlcanceApi) => SetMetadata(ALCANCE, alcance);

export type PeticionPublica = Peticion & { acceso?: ContextoAcceso; credencialId?: string };

@Injectable()
export class CredencialGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly credenciales: CredencialesService,
    private readonly bitacora: BitacoraService,
    private readonly intentos: Intentos,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const alcance = this.reflector.get<AlcanceApi | undefined>(ALCANCE, contexto.getHandler());
    if (!alcance) return true;

    const peticion = contexto.switchToHttp().getRequest<PeticionPublica>();
    const clave = /^Bearer (\S+)$/.exec(peticion.headers.authorization ?? '')?.[1];
    if (!clave) throw new NoAutenticado('CREDENCIAL_INVALIDA', 'Envíe su credencial.');

    const identificada = await this.credenciales.identificar(clave).catch(async (error) => {
      // Probar claves al azar tiene el mismo tope que probar contraseñas.
      await this.intentos.consumirCupo(
        `api-ip:${peticion.ip ?? ''}`,
        POLITICA.limiteAutenticacionIp,
      );
      throw error;
    });
    const { empresaId, credencial } = identificada;
    const ruta = (peticion.route as { path: string }).path;
    peticion.credencialId = credencial.id;
    peticion.alResponder = (resultado, error) =>
      this.bitacora.anotar(empresaId, {
        credencialId: credencial.id,
        webhookId: null,
        operacion: `${peticion.method} ${ruta}`,
        resultado,
        exito: resultado < 400,
        error,
      });

    // HU-069 CA1.
    await this.intentos.consumirCupo(`api:${credencial.id}`, credencial.limiteMinuto);
    peticion.acceso = await this.credenciales.autorizar(identificada, alcance);
    return true;
  }
}

/** Anota las llamadas que terminan bien; las que fallan las anota el filtro de errores. */
@Injectable()
export class AnotarLlamada implements NestInterceptor {
  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const http = contexto.switchToHttp();
    const peticion = http.getRequest<PeticionPublica>();
    const respuesta = http.getResponse<Response>();
    return siguiente.handle().pipe(
      mergeMap(async (cuerpo: unknown) => {
        await peticion.alResponder?.(respuesta.statusCode, null);
        return cuerpo;
      }),
    );
  }
}
