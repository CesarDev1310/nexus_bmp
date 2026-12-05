import type { Cambio } from './cambios';

/** Catálogo de acciones auditadas. Cada historia agrega las suyas (HU-046 CA1). */
export type Accion =
  | 'sesion.inicio'
  | 'sesion.cierre'
  | 'sesion.reutilizacion_token'
  | 'sesion.revocacion'
  | 'cuenta.bloqueo'
  | 'cuenta.recuperacion_solicitada'
  | 'cuenta.contrasena_restablecida'
  | 'cuenta.contrasena_cambiada'
  | 'cuenta.activacion'
  | 'mfa.activacion'
  | 'mfa.restablecimiento'
  | 'plataforma.superadmin_creado'
  | 'plataforma.superadmin_estado'
  | 'plataforma.recuperacion'
  | 'empresa.creacion'
  | 'empresa.modificacion'
  | 'empresa.estado'
  | 'empresa.modulos'
  | 'empresa.parametros'
  | 'empresa.calendario'
  | 'delegacion.creacion'
  | 'delegacion.anulacion'
  | 'preferencias.modificacion'
  | 'area.creacion'
  | 'area.modificacion'
  | 'cargo.creacion'
  | 'cargo.modificacion'
  | 'rol.creacion'
  | 'rol.modificacion'
  | 'rol.eliminacion'
  | 'usuario.invitacion'
  | 'usuario.modificacion'
  | 'usuario.estado'
  | 'tipo_solicitud.creacion'
  | 'tipo_solicitud.modificacion'
  | 'flujo.activacion'
  | 'adjunto.carga'
  | 'adjunto.eliminacion'
  | 'adjunto.descarga'
  | 'adjunto.sensible'
  | 'adjunto.rechazado'
  | 'solicitud.creacion'
  | 'solicitud.envio'
  | 'solicitud.aprobacion'
  | 'solicitud.rechazo'
  | 'solicitud.observacion'
  | 'solicitud.reenvio'
  | 'solicitud.cancelacion'
  | 'solicitud.anulacion'
  | 'solicitud.reasignacion'
  | 'solicitud.exportacion'
  | 'solicitud.cierre'
  | 'solicitud.modificacion_cerrada'
  | 'suscripcion.creacion'
  | 'suscripcion.renovacion'
  | 'suscripcion.estado'
  | 'auditoria.consulta'
  | 'auditoria.exportacion'
  | 'datos_personales.exportacion'
  | 'datos_personales.anonimizacion'
  | 'paquete.solicitud'
  | 'paquete.generacion'
  | 'paquete.descarga'
  | 'retencion.politica'
  | 'retencion.depuracion'
  | 'documento.carga'
  | 'documento.version'
  | 'documento.modificacion'
  | 'documento.eliminacion'
  | 'documento.descarga'
  | 'documento.rechazado'
  | 'centro_costo.creacion'
  | 'centro_costo.modificacion'
  | 'centro_costo.eliminacion'
  | 'proveedor.creacion'
  | 'proveedor.modificacion'
  | 'orden.creacion'
  | 'orden.modificacion'
  | 'orden.emision'
  | 'orden.anulacion'
  | 'orden.cierre'
  | 'orden.exportacion'
  | 'gasto.anulacion'
  | 'gasto.exportacion'
  | 'catalogo_gasto.creacion'
  | 'catalogo_gasto.modificacion'
  | 'tarea.creacion'
  | 'tarea.modificacion'
  | 'tarea.exportacion'
  | 'acceso.denegado';

export type Resultado = 'exito' | 'fallo' | 'denegado';

export type Detalle = Record<string, string | number | boolean | null | string[] | Cambio[]>;

/**
 * La auditoría guarda identificadores (D-21). Los motivos y los valores anteriores y nuevos van
 * en `detalle`, que vive en el almacén que sí puede anonimizarse. Nunca contraseñas, tokens ni
 * contenido de archivos (HU-046 CA4).
 */
export interface EventoAuditoria {
  usuarioId: string | null;
  accion: Accion;
  entidad: string;
  entidadId: string | null;
  resultado: Resultado;
  detalle?: Detalle;
  /** HU-067. Viven en el almacén anonimizable, junto al detalle (D-21). */
  cambios?: Cambio[];
}
