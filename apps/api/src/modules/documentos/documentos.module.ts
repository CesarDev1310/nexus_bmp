import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { OrganizacionModule } from '../organizacion';
import { DocumentosService } from './application/documentos.service';
import { RepositorioDocumentos } from './application/repositorio';
import { DocumentosController } from './infrastructure/documentos.controller';
import { RepositorioDocumentosKysely } from './infrastructure/repositorio.kysely';

@Module({
  imports: [EmpresasModule, AccesosModule, OrganizacionModule],
  controllers: [DocumentosController],
  providers: [
    DocumentosService,
    { provide: RepositorioDocumentos, useClass: RepositorioDocumentosKysely },
  ],
  exports: [DocumentosService],
})
export class DocumentosModule {}
