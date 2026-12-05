export { SolicitudesModule } from './solicitudes.module';
export { SolicitudesService } from './application/solicitudes.service';
export { ConsultasService } from './application/consultas.service';
export { PlazosService } from './application/plazos.service';
export { IndicadoresService } from './application/indicadores.service';
export { indicador } from './domain/indicadores';
export {
  type SolicitudDeCompra,
  SolicitudesDeCompraService,
} from './application/solicitudes-de-compra.service';
export {
  type SolicitudDeGasto,
  SolicitudesDeGastoService,
} from './application/solicitudes-de-gasto.service';
export { type Envio, type SolicitudCambiada, TiposDeSistema } from './application/tipos-de-sistema';
