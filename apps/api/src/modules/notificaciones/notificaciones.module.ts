import { Module } from '@nestjs/common';
import { NotificacionesController } from './infrastructure/notificaciones.controller';

@Module({ controllers: [NotificacionesController] })
export class NotificacionesModule {}
