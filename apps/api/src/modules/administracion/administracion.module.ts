import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { OrganizacionModule } from '../organizacion';
import { BitacoraService } from './application/bitacora.service';
import { DatosPersonalesService } from './application/datos-personales.service';
import { PaquetesService } from './application/paquetes.service';
import { ParametrosService } from './application/parametros.service';
import { PlataformaService } from './application/plataforma.service';
import {
  RepositorioPaquetes,
  RepositorioSuscripciones,
} from './application/repositorio-plataforma';
import { SuscripcionesService } from './application/suscripciones.service';
import { BitacoraController } from './infrastructure/bitacora.controller';
import {
  DatosPersonalesController,
  PaquetesController,
  PlataformaDatosController,
} from './infrastructure/datos.controller';
import { EmpresaController } from './infrastructure/empresa.controller';
import { PlataformaEmpresasController } from './infrastructure/plataforma.controller';
import {
  RepositorioPaquetesKysely,
  RepositorioSuscripcionesKysely,
} from './infrastructure/repositorio-plataforma.kysely';

@Module({
  imports: [EmpresasModule, AccesosModule, OrganizacionModule, ExportacionesModule],
  controllers: [
    PlataformaEmpresasController,
    PlataformaDatosController,
    PaquetesController,
    EmpresaController,
    BitacoraController,
    DatosPersonalesController,
  ],
  providers: [
    PlataformaService,
    ParametrosService,
    BitacoraService,
    SuscripcionesService,
    PaquetesService,
    DatosPersonalesService,
    { provide: RepositorioSuscripciones, useClass: RepositorioSuscripcionesKysely },
    { provide: RepositorioPaquetes, useClass: RepositorioPaquetesKysely },
  ],
})
export class AdministracionModule {}
