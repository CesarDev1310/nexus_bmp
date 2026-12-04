import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo';
import { IdentidadModule } from '../identidad';
import { NotificacionesService } from './application/notificaciones.service';
import { RepositorioNotificaciones } from './application/repositorio-notificaciones';
import { NotificacionesController } from './infrastructure/notificaciones.controller';
import { RepositorioNotificacionesKysely } from './infrastructure/repositorio-notificaciones.kysely';

@Module({
  imports: [CorreoModule, IdentidadModule],
  controllers: [NotificacionesController],
  providers: [
    NotificacionesService,
    { provide: RepositorioNotificaciones, useClass: RepositorioNotificacionesKysely },
  ],
  exports: [NotificacionesService],
})
export class NotificacionesModule {}
