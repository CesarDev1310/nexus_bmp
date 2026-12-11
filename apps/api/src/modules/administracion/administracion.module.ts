import { Module } from '@nestjs/common';
import { CONFIGURACION } from '../../shared/configuracion';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { BitacoraService } from './application/bitacora.service';
import { DatosPersonalesService } from './application/datos-personales.service';
import { PaquetesService } from './application/paquetes.service';
import { ParametrosService } from './application/parametros.service';
import { PagosService } from './application/pagos.service';
import { PasarelaPagos } from './application/pasarela-pagos';
import { PlanesService } from './application/planes.service';
import { PlataformaService } from './application/plataforma.service';
import { RepositorioPagos } from './application/repositorio-pagos';
import {
  RepositorioPaquetes,
  RepositorioPlanes,
  RepositorioSuscripciones,
} from './application/repositorio-plataforma';
import { SuscripcionesService } from './application/suscripciones.service';
import { BitacoraController } from './infrastructure/bitacora.controller';
import {
  DatosPersonalesController,
  MiPlanController,
  PaquetesController,
  PlataformaDatosController,
} from './infrastructure/datos.controller';
import { EmpresaController } from './infrastructure/empresa.controller';
import { crearPasarela } from './infrastructure/pasarela-simulada';
import {
  PagosController,
  SimuladorPagosController,
  WebhookPagosController,
} from './infrastructure/pagos.controller';
import { RepositorioPagosKysely } from './infrastructure/repositorio-pagos.kysely';
import { PlataformaEmpresasController } from './infrastructure/plataforma.controller';
import {
  RepositorioPaquetesKysely,
  RepositorioPlanesKysely,
  RepositorioSuscripcionesKysely,
} from './infrastructure/repositorio-plataforma.kysely';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    ExportacionesModule,
    NotificacionesModule,
  ],
  controllers: [
    PlataformaEmpresasController,
    PlataformaDatosController,
    PaquetesController,
    EmpresaController,
    BitacoraController,
    DatosPersonalesController,
    MiPlanController,
    PagosController,
    WebhookPagosController,
    SimuladorPagosController,
  ],
  providers: [
    PlanesService,
    { provide: RepositorioPlanes, useClass: RepositorioPlanesKysely },
    PlataformaService,
    ParametrosService,
    BitacoraService,
    SuscripcionesService,
    PaquetesService,
    DatosPersonalesService,
    PagosService,
    { provide: RepositorioPagos, useClass: RepositorioPagosKysely },
    { provide: PasarelaPagos, useFactory: crearPasarela, inject: [CONFIGURACION] },
    { provide: RepositorioSuscripciones, useClass: RepositorioSuscripcionesKysely },
    { provide: RepositorioPaquetes, useClass: RepositorioPaquetesKysely },
  ],
})
export class AdministracionModule {}
