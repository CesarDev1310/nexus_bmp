import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo';
import { EmpresasModule } from '../empresas';
import { IdentidadModule } from '../identidad';
import { NotificacionesService } from './application/notificaciones.service';
import { RecordatoriosService } from './application/recordatorios.service';
import { RepositorioNotificaciones } from './application/repositorio-notificaciones';
import { RepositorioRecordatorios } from './application/repositorio-recordatorios';
import { EnviosController } from './infrastructure/envios.controller';
import { NotificacionesController } from './infrastructure/notificaciones.controller';
import { RepositorioNotificacionesKysely } from './infrastructure/repositorio-notificaciones.kysely';
import { RepositorioRecordatoriosKysely } from './infrastructure/repositorio-recordatorios.kysely';

@Module({
  imports: [CorreoModule, IdentidadModule, EmpresasModule],
  controllers: [EnviosController, NotificacionesController],
  providers: [
    NotificacionesService,
    RecordatoriosService,
    { provide: RepositorioRecordatorios, useClass: RepositorioRecordatoriosKysely },
    { provide: RepositorioNotificaciones, useClass: RepositorioNotificacionesKysely },
  ],
  exports: [NotificacionesService, RecordatoriosService],
})
export class NotificacionesModule {}
