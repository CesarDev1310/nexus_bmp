import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { DocumentosService } from './application/documentos.service';
import { RepositorioDocumentos } from './application/repositorio';
import { VencimientosService } from './application/vencimientos.service';
import { DocumentosController } from './infrastructure/documentos.controller';
import { RepositorioDocumentosKysely } from './infrastructure/repositorio.kysely';
import { FuenteDocumentosIA } from './application/fuente-ia';

@Module({
  imports: [EmpresasModule, AccesosModule, OrganizacionModule, NotificacionesModule],
  controllers: [DocumentosController],
  providers: [
    FuenteDocumentosIA,
    DocumentosService,
    VencimientosService,
    { provide: RepositorioDocumentos, useClass: RepositorioDocumentosKysely },
  ],
  exports: [DocumentosService],
})
export class DocumentosModule {}
