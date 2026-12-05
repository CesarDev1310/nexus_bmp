import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { CatalogoGastoService } from './application/catalogo.service';
import { GastosService } from './application/gastos.service';
import { ReporteGastos } from './application/reporte-gastos';
import { RepositorioCatalogoGasto, RepositorioGastos } from './application/repositorios';
import { CatalogoGastoController } from './infrastructure/catalogo.controller';
import { GastosController } from './infrastructure/gastos.controller';
import { RepositorioCatalogoGastoKysely } from './infrastructure/repositorio-catalogo.kysely';
import { RepositorioGastosKysely } from './infrastructure/repositorio-gastos.kysely';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    ExportacionesModule,
    SolicitudesModule,
  ],
  controllers: [GastosController, CatalogoGastoController],
  providers: [
    GastosService,
    CatalogoGastoService,
    ReporteGastos,
    { provide: RepositorioGastos, useClass: RepositorioGastosKysely },
    { provide: RepositorioCatalogoGasto, useClass: RepositorioCatalogoGastoKysely },
  ],
})
export class GastosModule {}
