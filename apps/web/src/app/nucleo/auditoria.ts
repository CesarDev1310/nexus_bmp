export interface EntradaAuditoria {
  id: string;
  fecha: string;
  usuarioId: string | null;
  usuario: string;
  accion: string;
  entidad: string;
  entidadId: string | null;
  resultado: 'exito' | 'fallo' | 'denegado';
  ip: string | null;
  detalle: Record<string, unknown> | null;
}

export const RESULTADOS: Record<EntradaAuditoria['resultado'], string> = {
  exito: 'Correcto',
  fallo: 'Fallido',
  denegado: 'Denegado',
};

const ACCIONES: Record<string, string> = {
  'sesion.inicio': 'Inicio de sesión',
  'sesion.cierre': 'Cierre de sesión',
  'sesion.reutilizacion_token': 'Reutilización de token de sesión',
  'sesion.revocacion': 'Sesiones revocadas',
  'cuenta.bloqueo': 'Cuenta bloqueada',
  'cuenta.recuperacion_solicitada': 'Recuperación de contraseña pedida',
  'cuenta.contrasena_restablecida': 'Contraseña restablecida',
  'cuenta.contrasena_cambiada': 'Contraseña cambiada',
  'cuenta.activacion': 'Cuenta activada',
  'mfa.activacion': 'Segundo factor activado',
  'mfa.restablecimiento': 'Segundo factor restablecido',
  'plataforma.superadmin_creado': 'Superadministrador creado',
  'plataforma.superadmin_estado': 'Estado de Superadministrador',
  'plataforma.recuperacion': 'Recuperación de plataforma',
  'empresa.creacion': 'Empresa registrada',
  'empresa.modificacion': 'Empresa modificada',
  'empresa.estado': 'Estado de la empresa',
  'empresa.modulos': 'Módulos de la empresa',
  'empresa.parametros': 'Parámetros de la empresa',
  'empresa.calendario': 'Calendario laboral',
  'delegacion.creacion': 'Delegación creada',
  'delegacion.anulacion': 'Delegación anulada',
  'preferencias.modificacion': 'Preferencias de aviso',
  'area.creacion': 'Área creada',
  'area.modificacion': 'Área modificada',
  'cargo.creacion': 'Cargo creado',
  'cargo.modificacion': 'Cargo modificado',
  'rol.creacion': 'Rol creado',
  'rol.modificacion': 'Rol modificado',
  'rol.eliminacion': 'Rol eliminado',
  'usuario.invitacion': 'Usuario invitado',
  'usuario.modificacion': 'Usuario modificado',
  'usuario.estado': 'Estado de usuario',
  'tipo_solicitud.creacion': 'Tipo de solicitud creado',
  'tipo_solicitud.modificacion': 'Tipo de solicitud modificado',
  'flujo.activacion': 'Flujo activado',
  'adjunto.carga': 'Archivo cargado',
  'adjunto.eliminacion': 'Archivo eliminado',
  'adjunto.descarga': 'Archivo descargado',
  'adjunto.sensible': 'Archivo marcado como sensible',
  'adjunto.rechazado': 'Archivo rechazado',
  'solicitud.creacion': 'Solicitud creada',
  'solicitud.envio': 'Solicitud enviada',
  'solicitud.aprobacion': 'Solicitud aprobada',
  'solicitud.rechazo': 'Solicitud rechazada',
  'solicitud.observacion': 'Solicitud observada',
  'solicitud.reenvio': 'Solicitud reenviada',
  'solicitud.cancelacion': 'Solicitud cancelada',
  'solicitud.anulacion': 'Solicitud anulada',
  'solicitud.reasignacion': 'Solicitud reasignada',
  'solicitud.exportacion': 'Solicitudes exportadas',
  'solicitud.cierre': 'Solicitud cerrada',
  'solicitud.modificacion_cerrada': 'Solicitud cerrada modificada',
  'suscripcion.creacion': 'Suscripción registrada',
  'suscripcion.renovacion': 'Suscripción renovada',
  'suscripcion.estado': 'Estado de la suscripción',
  'auditoria.consulta': 'Consulta de auditoría',
  'auditoria.exportacion': 'Auditoría exportada',
  'datos_personales.exportacion': 'Datos personales exportados',
  'datos_personales.anonimizacion': 'Datos personales suprimidos',
  'paquete.solicitud': 'Paquete de datos pedido',
  'paquete.generacion': 'Paquete de datos generado',
  'paquete.descarga': 'Paquete de datos descargado',
  'retencion.politica': 'Política de retención',
  'retencion.depuracion': 'Depuración por retención',
  'documento.carga': 'Documento cargado',
  'documento.version': 'Documento: nueva versión',
  'documento.modificacion': 'Documento modificado',
  'documento.eliminacion': 'Documento eliminado',
  'documento.descarga': 'Documento descargado',
  'documento.rechazado': 'Documento rechazado',
  'centro_costo.creacion': 'Centro de costo creado',
  'centro_costo.modificacion': 'Centro de costo modificado',
  'centro_costo.eliminacion': 'Centro de costo eliminado',
  'proveedor.creacion': 'Proveedor creado',
  'proveedor.modificacion': 'Proveedor modificado',
  'orden.creacion': 'Orden de compra creada',
  'orden.modificacion': 'Orden de compra modificada',
  'orden.emision': 'Orden de compra emitida',
  'orden.anulacion': 'Orden de compra anulada',
  'orden.cierre': 'Orden de compra cerrada con saldo',
  'orden.exportacion': 'Orden de compra exportada',
  'gasto.anulacion': 'Gasto anulado',
  'gasto.exportacion': 'Gastos exportados',
  'catalogo_gasto.creacion': 'Categoría de gasto creada',
  'catalogo_gasto.modificacion': 'Categoría de gasto modificada',
  'tarea.creacion': 'Tarea creada',
  'tarea.modificacion': 'Tarea modificada',
  'tarea.exportacion': 'Tareas exportadas',
  'acceso.denegado': 'Acceso denegado',
};

const ENTIDADES: Record<string, string> = {
  adjunto: 'Archivo',
  area: 'Área',
  auditoria: 'Auditoría',
  cargo: 'Cargo',
  centro_costo: 'Centro de costo',
  documento: 'Documento',
  gasto: 'Gasto',
  catalogo_gasto: 'Categoría de gasto',
  tarea: 'Tarea',
  orden_compra: 'Orden de compra',
  proveedor: 'Proveedor',
  empresa: 'Empresa',
  delegacion: 'Delegación',
  preferencias: 'Preferencias de aviso',
  paquete_datos: 'Paquete de datos',
  retencion: 'Retención',
  rol: 'Rol',
  sesion: 'Sesión',
  solicitud: 'Solicitud',
  suscripcion: 'Suscripción',
  tipo_solicitud: 'Tipo de solicitud',
  usuario: 'Usuario',
};

export const nombreAccion = (accion: string): string => ACCIONES[accion] ?? accion;

export const nombreEntidad = (entidad: string): string => ENTIDADES[entidad] ?? entidad;

export interface Cambio {
  campo: string;
  antes: string | null;
  despues: string | null;
}

export function cambiosDe(entrada: EntradaAuditoria): Cambio[] {
  const cambios = entrada.detalle?.['cambios'];
  return Array.isArray(cambios) ? (cambios as Cambio[]) : [];
}

/** El resto del detalle, como pares legibles. */
export function datosDe(entrada: EntradaAuditoria): [string, string][] {
  return Object.entries(entrada.detalle ?? {})
    .filter(([clave, valor]) => clave !== 'cambios' && valor !== null)
    .map(([clave, valor]) => [clave, typeof valor === 'string' ? valor : JSON.stringify(valor)]);
}
