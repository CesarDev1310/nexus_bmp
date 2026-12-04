/** Reglas de D-07, D-08, HU-052, HU-054 y la sección 2.2. */
export const POLITICA = {
  accesoSeg: 15 * 60,
  inactividadSeg: 30 * 60,
  duracionMaximaSeg: 12 * 60 * 60,
  graciaRefrescoSeg: 10,
  intentosMaximos: 5,
  bloqueoSeg: 15 * 60,
  ventanaSeg: 60,
  limiteAutenticacionCuentaIp: 10,
  limiteAutenticacionIp: 100,
  limiteUsuario: 100,
  recuperacionSeg: 30 * 60,
  invitacionSeg: 72 * 60 * 60,
  desafioMfaSeg: 5 * 60,
  codigosRecuperacion: 10,
} as const;

export type EstadoCuenta = 'Invitado' | 'Activo' | 'Inactivo' | 'Bloqueado';

export interface Rechazo {
  codigo: string;
  mensaje: string;
}

/**
 * Motivo por el que una cuenta no puede entrar. Solo se revela después de comprobar la
 * contraseña (HU-001 CA4).
 */
export function motivoDeRechazo(estado: EstadoCuenta, empresaActiva: boolean): Rechazo | null {
  if (estado === 'Inactivo') {
    return { codigo: 'CUENTA_INACTIVA', mensaje: 'Su cuenta está inactiva.' };
  }
  if (estado === 'Bloqueado') {
    return { codigo: 'CUENTA_BLOQUEADA', mensaje: 'Su cuenta está bloqueada.' };
  }
  if (estado === 'Invitado') {
    return { codigo: 'CUENTA_SIN_ACTIVAR', mensaje: 'Su cuenta todavía no está activada.' };
  }
  if (!empresaActiva) {
    return { codigo: 'EMPRESA_NO_ACTIVA', mensaje: 'El acceso de su empresa no está activo.' };
  }
  return null;
}

/** Tiempo que le queda a la sesión si la persona no hace nada más (HU-001 CA10). */
export function vigenciaSesion(
  ultimaActividad: Date,
  expiraEn: Date,
  ahora: Date,
): { expiraEnSegundos: number; limitadaPorDuracionMaxima: boolean } {
  const porInactividad = ultimaActividad.getTime() + POLITICA.inactividadSeg * 1000;
  const limite = Math.min(porInactividad, expiraEn.getTime());
  return {
    expiraEnSegundos: Math.max(0, Math.floor((limite - ahora.getTime()) / 1000)),
    limitadaPorDuracionMaxima: expiraEn.getTime() <= porInactividad,
  };
}
