import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { ComprasModule } from '../compras';
import { EmpresasModule } from '../empresas';
import { GastosModule } from '../gastos';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { GeneradorPdfTendencias } from './application/impresion';
import { TendenciasService } from './application/tendencias.service';
import { GeneradorPdfTendenciasKit } from './infrastructure/pdf';
import { TendenciasController } from './infrastructure/tendencias.controller';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    SolicitudesModule,
    GastosModule,
    ComprasModule,
  ],
  controllers: [TendenciasController],
  providers: [
    TendenciasService,
    { provide: GeneradorPdfTendencias, useClass: GeneradorPdfTendenciasKit },
  ],
})
export class AnaliticaModule {}
