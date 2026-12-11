import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { DocumentosModule } from '../documentos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { InventarioModule } from '../inventario';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { CotizacionesService } from './application/cotizaciones.service';
import { GeneradorPdf } from './application/impresion';
import { OrdenesService } from './application/ordenes.service';
import { ProveedoresService } from './application/proveedores.service';
import { ReporteComprasService } from './application/reporte-compras.service';
import {
  RepositorioCotizaciones,
  RepositorioOrdenes,
  RepositorioProveedores,
} from './application/repositorios';
import { CotizacionesController } from './infrastructure/cotizaciones.controller';
import { OrdenesController } from './infrastructure/ordenes.controller';
import { GeneradorPdfKit } from './infrastructure/pdf';
import { ProveedoresController } from './infrastructure/proveedores.controller';
import { RepositorioCotizacionesKysely } from './infrastructure/repositorio-cotizaciones.kysely';
import { RepositorioOrdenesKysely } from './infrastructure/repositorio-ordenes.kysely';
import { RepositorioProveedoresKysely } from './infrastructure/repositorio-proveedores.kysely';
import { FuenteComprasIA } from './application/fuente-ia';
import { DetectorOrdenesAtipicas } from './application/detector-anomalias';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    DocumentosModule,
    SolicitudesModule,
    ExportacionesModule,
    InventarioModule,
  ],
  controllers: [ProveedoresController, OrdenesController, CotizacionesController],
  exports: [ReporteComprasService],
  providers: [
    DetectorOrdenesAtipicas,
    FuenteComprasIA,
    ProveedoresService,
    OrdenesService,
    CotizacionesService,
    ReporteComprasService,
    { provide: RepositorioProveedores, useClass: RepositorioProveedoresKysely },
    { provide: RepositorioOrdenes, useClass: RepositorioOrdenesKysely },
    { provide: RepositorioCotizaciones, useClass: RepositorioCotizacionesKysely },
    { provide: GeneradorPdf, useClass: GeneradorPdfKit },
  ],
})
export class ComprasModule {}
