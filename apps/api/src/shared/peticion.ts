import { SetMetadata } from '@nestjs/common';
import type { Request } from 'express';

export interface SesionActiva {
  sesionId: string;
  usuarioId: string;
  /** Nulo: identidad de plataforma (Superadministrador). */
  empresaId: string | null;
}

export type Peticion = Request & {
  correlacionId: string;
  sesion?: SesionActiva;
  /** Lo pone la API pública para anotar cómo terminó la llamada (HU-069 CA2). */
  alResponder?: (estado: number, error: string | null) => Promise<void>;
};

export const CON_CREDENCIAL = 'autenticaConCredencial';

/** Rutas sin cookies de sesión: no hay nada que un sitio ajeno pueda aprovechar (CSRF). */
export const AutenticaConCredencial = () => SetMetadata(CON_CREDENCIAL, true);

/** Datos de la petición que acompañan a cada evento de auditoría. */
export interface OrigenPeticion {
  correlacionId: string;
  ip: string | null;
}

export function origenDe(peticion: Peticion): OrigenPeticion {
  return { correlacionId: peticion.correlacionId, ip: peticion.ip ?? null };
}
