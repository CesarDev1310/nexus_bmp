export { AuditoriaModule } from './auditoria.module';
export { AuditoriaService } from './application/auditoria.service';
export type { Accion, Detalle, EventoAuditoria, Resultado } from './domain/evento';
export type { FiltroBitacora, Registrado } from './application/repositorio-auditoria';
export { type Cambio, diferencias, enmascarar } from './domain/cambios';
