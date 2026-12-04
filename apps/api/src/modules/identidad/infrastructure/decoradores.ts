import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import type { SesionValidada } from '../application/puertos';

export const ES_PUBLICO = 'esPublico';
export const SIN_ACTIVIDAD = 'sinActividad';

/** Ruta accesible sin sesión. Todo lo demás exige sesión. */
export const Publico = () => SetMetadata(ES_PUBLICO, true);

/**
 * Consulta automática (sondeos): no renueva la inactividad. La decide el servidor por ruta,
 * nunca un indicador del cliente (D-07).
 */
export const SinActividad = () => SetMetadata(SIN_ACTIVIDAD, true);

export const Sesion = createParamDecorator(
  (_: unknown, contexto: ExecutionContext): SesionValidada => {
    const sesion = contexto.switchToHttp().getRequest<Peticion>().sesion;
    if (!sesion) throw new NoAutenticado();
    return sesion as SesionValidada;
  },
);
