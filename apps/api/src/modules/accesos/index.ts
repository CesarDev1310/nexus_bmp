export { AccesosModule } from './accesos.module';
export { AccesosService } from './application/accesos.service';
export type { ContextoAcceso } from './application/contexto';
export { Acceso, ConAcceso, Requiere, RequiereModulo } from './infrastructure/acceso';
export {
  type Alcance,
  clavePermiso,
  type ClaveRol,
  type Efectivos,
  type Operacion,
  type RolBase,
  ROLES_PREDEFINIDOS,
} from './domain/permisos';
