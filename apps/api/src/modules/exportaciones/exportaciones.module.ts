import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { IdentidadModule } from '../identidad';
import { OperacionModule } from '../operacion';
import { ExportacionesService } from './application/exportaciones.service';
import { RepositorioExportaciones } from './application/repositorio-exportaciones';
import { ExportacionesController } from './infrastructure/exportaciones.controller';
import { RepositorioExportacionesKysely } from './infrastructure/repositorio-exportaciones.kysely';

@Module({
  imports: [OperacionModule, EmpresasModule, IdentidadModule, AccesosModule],
  controllers: [ExportacionesController],
  providers: [
    ExportacionesService,
    { provide: RepositorioExportaciones, useClass: RepositorioExportacionesKysely },
  ],
  exports: [ExportacionesService],
})
export class ExportacionesModule {}
