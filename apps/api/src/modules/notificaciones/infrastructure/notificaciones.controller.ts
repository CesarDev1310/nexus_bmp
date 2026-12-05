import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsString, ValidateNested } from 'class-validator';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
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
  @ApiProperty({ nullable: true, type: String }) enlace!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) creada!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) leidaEn!: Date | null;
}

class CanalesDto {
  @ApiProperty() @IsString() evento!: string;
  @ApiProperty() @IsBoolean() interna!: boolean;
  @ApiProperty() @IsBoolean() correo!: boolean;
}

class PreferenciasDto {
  @ApiProperty({ type: [CanalesDto] })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CanalesDto)
  eventos!: CanalesDto[];
}

class EventoPreferenciaDto {
  @ApiProperty() evento!: string;
  @ApiProperty() interna!: boolean;
  @ApiProperty() correo!: boolean;
  @ApiProperty() obligatorio!: boolean;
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

  /** HU-064: las propias. */
  @Get('preferencias')
  @ApiOkResponse({ type: [EventoPreferenciaDto] })
  preferencias(@Sesion() sesion: SesionEmpresa): Promise<EventoPreferenciaDto[]> {
    return this.notificaciones.preferencias(sesion.empresaId, sesion.usuarioId);
  }

  @Put('preferencias')
  @HttpCode(204)
  @ApiNoContentResponse()
  guardarPreferencias(
    @Sesion() sesion: SesionEmpresa,
    @Body() { eventos }: PreferenciasDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.notificaciones.guardarPreferencias(
      sesion.empresaId,
      sesion.usuarioId,
      eventos,
      origenDe(peticion),
    );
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
