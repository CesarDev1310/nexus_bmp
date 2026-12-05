import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import type { SesionEmpresa, SesionValidada } from '../application/puertos';

export const ES_PUBLICO = 'esPublico';
export const SIN_ACTIVIDAD = 'sinActividad';
export const AMBITO = 'ambito';
export const PERMITE_SIN_MFA = 'permiteSinMfa';

export type Ambito = 'empresa' | 'plataforma' | 'comun';

/** Ruta accesible sin sesión. Todo lo demás exige sesión. */
export const Publico = () => SetMetadata(ES_PUBLICO, true);

/**
 * Consulta automática (sondeos): no renueva la inactividad. La decide el servidor por ruta,
 * nunca un indicador del cliente (D-07).
 */
export const SinActividad = () => SetMetadata(SIN_ACTIVIDAD, true);

/** Solo el Superadministrador. Sin esta marca ni `Comun`, la ruta es de empresa. */
export const SoloPlataforma = () => SetMetadata(AMBITO, 'plataforma' satisfies Ambito);

/** Propia de la cuenta: sirve a usuarios de empresa y al Superadministrador. */
export const Comun = () => SetMetadata(AMBITO, 'comun' satisfies Ambito);

/** Disponible mientras falta configurar el segundo factor obligatorio. */
export const PermiteSinMfa = () => SetMetadata(PERMITE_SIN_MFA, true);

function sesionDe(contexto: ExecutionContext): SesionValidada {
  const sesion = contexto.switchToHttp().getRequest<Peticion>().sesion;
  if (!sesion) throw new NoAutenticado();
  return sesion as SesionValidada;
}

/** Sesión de un usuario de empresa. El guard garantiza que la ruta no admite otra. */
export const Sesion = createParamDecorator(
  (_: unknown, contexto: ExecutionContext): SesionEmpresa => {
    const sesion = sesionDe(contexto);
    if (!sesion.empresaId) throw new NoAutenticado();
    return sesion as SesionEmpresa;
  },
);

/** Sesión de cualquier cuenta, para las rutas `Comun` y `SoloPlataforma`. */
export const SesionCuenta = createParamDecorator(
  (_: unknown, contexto: ExecutionContext): SesionValidada => sesionDe(contexto),
);
