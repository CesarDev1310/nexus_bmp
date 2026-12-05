export { CorreoModule } from './correo.module';
export { CorreoService, type RutaDeCorreo } from './application/correo.service';
export {
  type CorreoNuevo,
  type CorreoPendiente,
  type Envio,
  type EstadoEnvio,
  ESTADOS_ENVIO,
  type Mensaje,
  ProveedorCorreo,
  ProveedorSms,
  type ResumenCola,
} from './application/puertos';
