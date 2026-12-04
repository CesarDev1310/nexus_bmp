import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../shared/configuracion';
import { ErrorApi, ErrorValidacion } from '../shared/errores';
import type { Peticion } from '../shared/peticion';

export const CABECERA_CSRF = 'x-nexus-csrf';
const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CAMPO_EMPRESA = /^empresa[_-]?id$/i;

function contieneEmpresaId(valor: unknown, profundidad = 0): boolean {
  if (!valor || typeof valor !== 'object' || profundidad > 20) return false;
  return Object.entries(valor as Record<string, unknown>).some(
    ([clave, hijo]) => CAMPO_EMPRESA.test(clave) || contieneEmpresaId(hijo, profundidad + 1),
  );
}

/**
 * - CSRF (RNF-005): además de SameSite=Strict, toda escritura exige una cabecera propia, que
 *   otro origen no puede enviar porque la API no habilita CORS.
 * - HU-005 CA6: la empresa sale de la sesión; un `empresa_id` del cliente se rechaza.
 */
@Injectable()
export class ProteccionGuard implements CanActivate {
  constructor(@Inject(CONFIGURACION) private readonly configuracion: Configuracion) {}

  canActivate(contexto: ExecutionContext): boolean {
    const peticion = contexto.switchToHttp().getRequest<Peticion>();

    if (!METODOS_SEGUROS.has(peticion.method)) {
      const origen = peticion.headers.origin;
      if (
        peticion.headers[CABECERA_CSRF] !== '1' ||
        (origen && !this.configuracion.origenesPermitidos.includes(origen))
      ) {
        throw new ErrorApi(403, 'CSRF', 'La petición no es válida.');
      }
    }

    if (
      contieneEmpresaId(peticion.query) ||
      contieneEmpresaId(peticion.body) ||
      contieneEmpresaId(peticion.params)
    ) {
      throw new ErrorValidacion('La empresa se toma de la sesión.', 'empresa_id');
    }
    return true;
  }
}
