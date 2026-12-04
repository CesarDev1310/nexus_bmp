/** Catálogo de acciones auditadas. Cada historia agrega las suyas (HU-046 CA1). */
export type Accion =
  | 'sesion.inicio'
  | 'sesion.cierre'
  | 'sesion.reutilizacion_token'
  | 'cuenta.bloqueo'
  | 'acceso.denegado';

export type Resultado = 'exito' | 'fallo' | 'denegado';

/**
 * Solo identificadores (D-21). No hay campo de texto libre, así que contraseñas, tokens o
 * contenido de archivos no pueden colarse (HU-046 CA4).
 */
export interface EventoAuditoria {
  usuarioId: string | null;
  accion: Accion;
  entidad: string;
  entidadId: string | null;
  resultado: Resultado;
}
