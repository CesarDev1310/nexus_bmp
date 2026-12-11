import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { DocumentosModule } from '../documentos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { IdentidadModule } from '../identidad';
import { NotificacionesModule } from '../notificaciones';
import { OperacionModule } from '../operacion';
import { OrganizacionModule } from '../organizacion';
import { AdjuntosService } from './application/adjuntos.service';
import { AvisosService } from './application/avisos.service';
import { CierreService } from './application/cierre.service';
import { ConsultasService } from './application/consultas.service';
import { DecisionesService } from './application/decisiones.service';
import { DelegacionesService } from './application/delegaciones.service';
import { EtapasService } from './application/etapas.service';
import { ExportacionSolicitudes } from './application/exportacion-solicitudes';
import { IndicadoresService } from './application/indicadores.service';
import { IntegracionService } from './application/integracion.service';
import { PermisosSolicitudService } from './application/permisos.service';
import { PlazosService } from './application/plazos.service';
import {
  RepositorioAdjuntos,
  RepositorioDelegaciones,
  RepositorioSolicitudes,
  RepositorioTipos,
} from './application/repositorios';
import { SolicitudesService } from './application/solicitudes.service';
import { SolicitudesDeCompraService } from './application/solicitudes-de-compra.service';
import { SolicitudesDeGastoService } from './application/solicitudes-de-gasto.service';
import { TiposDeSistema } from './application/tipos-de-sistema';
import { TiposService } from './application/tipos.service';
import { AdjuntosController } from './infrastructure/adjuntos.controller';
import { DelegacionesController } from './infrastructure/delegaciones.controller';
import { RepositorioDelegacionesKysely } from './infrastructure/repositorio-delegaciones.kysely';
import { RepositorioAdjuntosKysely } from './infrastructure/repositorio-adjuntos.kysely';
import { RepositorioSolicitudesKysely } from './infrastructure/repositorio-solicitudes.kysely';
import { RepositorioTiposKysely } from './infrastructure/repositorio-tipos.kysely';
import { SolicitudesController } from './infrastructure/solicitudes.controller';
import { TiposController } from './infrastructure/tipos.controller';
import { FuenteSolicitudesIA } from './application/fuente-ia';

@Module({
  imports: [
    OperacionModule,
    EmpresasModule,
    IdentidadModule,
    AccesosModule,
    OrganizacionModule,
    NotificacionesModule,
    ExportacionesModule,
    DocumentosModule,
  ],
  controllers: [TiposController, SolicitudesController, AdjuntosController, DelegacionesController],
  exports: [
    SolicitudesService,
    SolicitudesDeCompraService,
    SolicitudesDeGastoService,
    TiposDeSistema,
    ConsultasService,
    PlazosService,
    IndicadoresService,
  ],
  providers: [
    FuenteSolicitudesIA,
    TiposService,
    SolicitudesService,
    DecisionesService,
    DelegacionesService,
    CierreService,
    IndicadoresService,
    ConsultasService,
    PermisosSolicitudService,
    EtapasService,
    AvisosService,
    AdjuntosService,
    PlazosService,
    ExportacionSolicitudes,
    IntegracionService,
    SolicitudesDeCompraService,
    SolicitudesDeGastoService,
    TiposDeSistema,
    { provide: RepositorioTipos, useClass: RepositorioTiposKysely },
    { provide: RepositorioSolicitudes, useClass: RepositorioSolicitudesKysely },
    { provide: RepositorioAdjuntos, useClass: RepositorioAdjuntosKysely },
    { provide: RepositorioDelegaciones, useClass: RepositorioDelegacionesKysely },
  ],
})
export class SolicitudesModule {}
