import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { DocumentosModule } from '../documentos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { OrganizacionModule } from '../organizacion';
import { ReporteTareas } from './application/reporte-tareas';
import { RepositorioTareas } from './application/repositorio-tareas';
import { TareasService } from './application/tareas.service';
import { RepositorioTareasKysely } from './infrastructure/repositorio-tareas.kysely';
import { TareasController } from './infrastructure/tareas.controller';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    DocumentosModule,
    ExportacionesModule,
  ],
  controllers: [TareasController],
  providers: [
    TareasService,
    ReporteTareas,
    { provide: RepositorioTareas, useClass: RepositorioTareasKysely },
  ],
})
export class TareasModule {}
