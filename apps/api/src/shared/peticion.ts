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
};

/** Datos de la petición que acompañan a cada evento de auditoría. */
export interface OrigenPeticion {
  correlacionId: string;
  ip: string | null;
}

export function origenDe(peticion: Peticion): OrigenPeticion {
  return { correlacionId: peticion.correlacionId, ip: peticion.ip ?? null };
}
