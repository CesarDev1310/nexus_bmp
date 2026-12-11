import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { DocumentosModule } from '../documentos';
import { EmpresasModule } from '../empresas';
import { ExportacionesModule } from '../exportaciones';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { AvisosDeTareas } from './application/avisos-tareas.service';
import { ReporteTareas } from './application/reporte-tareas';
import { RepositorioTareas } from './application/repositorio-tareas';
import { TareasService } from './application/tareas.service';
import { RepositorioTareasKysely } from './infrastructure/repositorio-tareas.kysely';
import { TareasController } from './infrastructure/tareas.controller';
import { FuenteTareasIA } from './application/fuente-ia';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    DocumentosModule,
    ExportacionesModule,
    NotificacionesModule,
  ],
  controllers: [TareasController],
  providers: [
    FuenteTareasIA,
    TareasService,
    AvisosDeTareas,
    ReporteTareas,
    { provide: RepositorioTareas, useClass: RepositorioTareasKysely },
  ],
  exports: [TareasService],
})
export class TareasModule {}
