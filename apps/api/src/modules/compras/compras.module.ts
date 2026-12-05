import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { DocumentosModule } from '../documentos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { GeneradorPdf } from './application/impresion';
import { OrdenesService } from './application/ordenes.service';
import { ProveedoresService } from './application/proveedores.service';
import { ReporteComprasService } from './application/reporte-compras.service';
import { RepositorioOrdenes, RepositorioProveedores } from './application/repositorios';
import { OrdenesController } from './infrastructure/ordenes.controller';
import { GeneradorPdfKit } from './infrastructure/pdf';
import { ProveedoresController } from './infrastructure/proveedores.controller';
import { RepositorioOrdenesKysely } from './infrastructure/repositorio-ordenes.kysely';
import { RepositorioProveedoresKysely } from './infrastructure/repositorio-proveedores.kysely';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    DocumentosModule,
    SolicitudesModule,
    ExportacionesModule,
  ],
  controllers: [ProveedoresController, OrdenesController],
  providers: [
    ProveedoresService,
    OrdenesService,
    ReporteComprasService,
    { provide: RepositorioProveedores, useClass: RepositorioProveedoresKysely },
    { provide: RepositorioOrdenes, useClass: RepositorioOrdenesKysely },
    { provide: GeneradorPdf, useClass: GeneradorPdfKit },
  ],
})
export class ComprasModule {}
