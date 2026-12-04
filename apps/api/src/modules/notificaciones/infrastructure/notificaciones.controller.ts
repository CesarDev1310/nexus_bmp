import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { Sesion, type SesionEmpresa, SinActividad } from '../../identidad';
import { NotificacionesService } from '../application/notificaciones.service';

class NoLeidasDto {
  @ApiProperty() total!: number;
}

class NotificacionDto {
  @ApiProperty() id!: string;
  @ApiProperty() tipo!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ nullable: true, type: String }) solicitudId!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) creada!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) leidaEn!: Date | null;
}

/** HU-040. Abrir una notificación lleva a la solicitud, que revalida los permisos (CA3). */
@ApiTags('notificaciones')
@Controller('notificaciones')
export class NotificacionesController {
  constructor(private readonly notificaciones: NotificacionesService) {}

  /** El sondeo no cuenta como actividad (HU-040 CA5). */
  @SinActividad()
  @Get('no-leidas')
  @ApiOkResponse({ type: NoLeidasDto })
  async noLeidas(@Sesion() sesion: SesionEmpresa): Promise<NoLeidasDto> {
    return { total: await this.notificaciones.noLeidas(sesion.empresaId, sesion.usuarioId) };
  }

  @Get()
  @RespuestaPaginada(NotificacionDto)
  listar(
    @Sesion() sesion: SesionEmpresa,
    @Query() consulta: ConsultaPaginada,
  ): Promise<Pagina<NotificacionDto>> {
    return this.notificaciones.listar(sesion.empresaId, sesion.usuarioId, consulta);
  }

  @Post('leidas')
  @HttpCode(204)
  @ApiNoContentResponse()
  marcarTodas(@Sesion() sesion: SesionEmpresa): Promise<void> {
    return this.notificaciones.marcarLeidas(sesion.empresaId, sesion.usuarioId);
  }

  @Post(':id/leida')
  @HttpCode(204)
  @ApiNoContentResponse()
  marcar(@Sesion() sesion: SesionEmpresa, @IdRuta('notificacion') id: string): Promise<void> {
    return this.notificaciones.marcarLeidas(sesion.empresaId, sesion.usuarioId, id);
  }
}
