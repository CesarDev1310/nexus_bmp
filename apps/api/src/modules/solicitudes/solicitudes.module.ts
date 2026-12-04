import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { IdentidadModule } from '../identidad';
import { NotificacionesModule } from '../notificaciones';
import { OperacionModule } from '../operacion';
import { OrganizacionModule } from '../organizacion';
import { AdjuntosService } from './application/adjuntos.service';
import { AvisosService } from './application/avisos.service';
import { ConsultasService } from './application/consultas.service';
import { DecisionesService } from './application/decisiones.service';
import { EtapasService } from './application/etapas.service';
import { ExportacionesService } from './application/exportaciones.service';
import { IntegracionService } from './application/integracion.service';
import { PermisosSolicitudService } from './application/permisos.service';
import { PlazosService } from './application/plazos.service';
import {
  RepositorioAdjuntos,
  RepositorioExportaciones,
  RepositorioSolicitudes,
  RepositorioTipos,
} from './application/repositorios';
import { SolicitudesService } from './application/solicitudes.service';
import { TiposService } from './application/tipos.service';
import { AdjuntosController } from './infrastructure/adjuntos.controller';
import {
  RepositorioAdjuntosKysely,
  RepositorioExportacionesKysely,
} from './infrastructure/repositorio-adjuntos.kysely';
import { RepositorioSolicitudesKysely } from './infrastructure/repositorio-solicitudes.kysely';
import { RepositorioTiposKysely } from './infrastructure/repositorio-tipos.kysely';
import { SolicitudesController } from './infrastructure/solicitudes.controller';
import { TiposController } from './infrastructure/tipos.controller';

@Module({
  imports: [
    OperacionModule,
    EmpresasModule,
    IdentidadModule,
    AccesosModule,
    OrganizacionModule,
    NotificacionesModule,
  ],
  controllers: [TiposController, SolicitudesController, AdjuntosController],
  providers: [
    TiposService,
    SolicitudesService,
    DecisionesService,
    ConsultasService,
    PermisosSolicitudService,
    EtapasService,
    AvisosService,
    AdjuntosService,
    PlazosService,
    ExportacionesService,
    IntegracionService,
    { provide: RepositorioTipos, useClass: RepositorioTiposKysely },
    { provide: RepositorioSolicitudes, useClass: RepositorioSolicitudesKysely },
    { provide: RepositorioAdjuntos, useClass: RepositorioAdjuntosKysely },
    { provide: RepositorioExportaciones, useClass: RepositorioExportacionesKysely },
  ],
})
export class SolicitudesModule {}
