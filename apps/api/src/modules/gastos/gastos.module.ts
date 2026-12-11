import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { CatalogoGastoService } from './application/catalogo.service';
import { GastosService } from './application/gastos.service';
import { PresupuestosService } from './application/presupuestos.service';
import { RendicionesService } from './application/rendiciones.service';
import { ReporteGastos } from './application/reporte-gastos';
import {
  RepositorioCatalogoGasto,
  RepositorioGastos,
  RepositorioPresupuestos,
  RepositorioRendiciones,
} from './application/repositorios';
import { CatalogoGastoController } from './infrastructure/catalogo.controller';
import { GastosController } from './infrastructure/gastos.controller';
import { PresupuestosController } from './infrastructure/presupuestos.controller';
import { RepositorioPresupuestosKysely } from './infrastructure/repositorio-presupuestos.kysely';
import { RepositorioRendicionesKysely } from './infrastructure/repositorio-rendiciones.kysely';
import { RepositorioCatalogoGastoKysely } from './infrastructure/repositorio-catalogo.kysely';
import { RepositorioGastosKysely } from './infrastructure/repositorio-gastos.kysely';
import { FuenteGastosIA } from './application/fuente-ia';
import { DetectorGastosAtipicos } from './application/detector-anomalias';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    ExportacionesModule,
    SolicitudesModule,
    NotificacionesModule,
  ],
  controllers: [GastosController, CatalogoGastoController, PresupuestosController],
  exports: [GastosService],
  providers: [
    DetectorGastosAtipicos,
    FuenteGastosIA,
    GastosService,
    CatalogoGastoService,
    ReporteGastos,
    RendicionesService,
    PresupuestosService,
    { provide: RepositorioRendiciones, useClass: RepositorioRendicionesKysely },
    { provide: RepositorioPresupuestos, useClass: RepositorioPresupuestosKysely },
    { provide: RepositorioGastos, useClass: RepositorioGastosKysely },
    { provide: RepositorioCatalogoGasto, useClass: RepositorioCatalogoGastoKysely },
  ],
})
export class GastosModule {}
