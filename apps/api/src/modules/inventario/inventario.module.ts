import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { ActivosService } from './application/activos.service';
import { CatalogoInventarioService } from './application/catalogo.service';
import { MovimientosService } from './application/movimientos.service';
import { RepositorioActivos } from './application/repositorio-activos';
import { ReporteInventarioService } from './application/reporte-inventario.service';
import { RepositorioInventario } from './application/repositorio-inventario';
import { ActivosController } from './infrastructure/activos.controller';
import { InventarioController } from './infrastructure/inventario.controller';
import { ReporteInventarioController } from './infrastructure/reporte.controller';
import { RepositorioActivosKysely } from './infrastructure/repositorio-activos.kysely';
import { RepositorioInventarioKysely } from './infrastructure/repositorio-inventario.kysely';
import { FuenteInventarioIA } from './application/fuente-ia';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    NotificacionesModule,
    ExportacionesModule,
  ],
  controllers: [InventarioController, ReporteInventarioController, ActivosController],
  providers: [
    FuenteInventarioIA,
    CatalogoInventarioService,
    MovimientosService,
    ActivosService,
    ReporteInventarioService,
    { provide: RepositorioInventario, useClass: RepositorioInventarioKysely },
    { provide: RepositorioActivos, useClass: RepositorioActivosKysely },
  ],
  exports: [CatalogoInventarioService, MovimientosService],
})
export class InventarioModule {}
