import { Body, Controller, Get, Headers, HttpCode, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { Fecha } from '../../../shared/dto';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, RequiereModulo } from '../../accesos';
import { type Delegaciones, DelegacionesService } from '../application/delegaciones.service';
import { ReferenciaDto } from './dto';

class DelegacionNuevaDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Elija a una persona.' })
  delegadoId!: string;

  @Fecha()
  desde!: string;

  @Fecha()
  hasta!: string;
}

class DelegacionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: ReferenciaDto }) titular!: ReferenciaDto;
  @ApiProperty({ type: ReferenciaDto }) delegado!: ReferenciaDto;
  @ApiProperty({ format: 'date' }) desde!: string;
  @ApiProperty({ format: 'date' }) hasta!: string;
  @ApiProperty({ enum: ['Programada', 'Vigente', 'Finalizada', 'Anulada'] }) estado!: string;
}

class DelegacionesDto {
  @ApiProperty({ format: 'date' }) hoy!: string;
  @ApiProperty({ type: [DelegacionDto] }) delegaciones!: DelegacionDto[];
  @ApiProperty({ type: [ReferenciaDto] }) candidatos!: ReferenciaDto[];
}

/** HU-059: cada persona gestiona las suyas. */
@ApiTags('delegaciones')
@Controller('delegaciones')
export class DelegacionesController {
  constructor(private readonly delegaciones: DelegacionesService) {}

  @Get()
  @RequiereModulo('solicitudes')
  @ApiOkResponse({ type: DelegacionesDto })
  listar(@Acceso() acceso: ContextoAcceso): Promise<Delegaciones> {
    return this.delegaciones.listar(acceso);
  }

  @Post()
  @RequiereModulo('solicitudes')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: DelegacionNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.delegaciones.crear(acceso, datos, clave, origenDe(peticion)) };
  }

  @Post(':id/anular')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  anular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('delegacion') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.delegaciones.anular(acceso, id, origenDe(peticion));
  }
}
