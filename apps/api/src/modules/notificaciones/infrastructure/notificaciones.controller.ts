import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { SinActividad } from '../../identidad';

class NoLeidasDto {
  @ApiProperty() total!: number;
}

/**
 * Versión mínima del sondeo de notificaciones: existe en R0 para verificar que no mantiene
 * viva la sesión (HU-001 CA9). El centro de notificaciones llega con HU-040.
 */
@ApiTags('notificaciones')
@Controller('notificaciones')
export class NotificacionesController {
  @SinActividad()
  @Get('no-leidas')
  @ApiOkResponse({ type: NoLeidasDto })
  noLeidas(): NoLeidasDto {
    return { total: 0 };
  }
}
