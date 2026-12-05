import { Body, Controller, Delete, Get, Headers, HttpCode, Post, Put, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsInt, IsUUID, Min } from 'class-validator';
import { Texto } from '../../../shared/dto';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, RequiereModulo } from '../../accesos';
import { CentrosService, type VistaCentro } from '../application/centros.service';

class CentroDto {
  @Texto(20)
  codigo!: string;

  @Texto()
  nombre!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'Seleccione un área.' })
  areaId!: string;

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

class CentroEdicionDto extends CentroDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

class CentroVistaDto extends CentroEdicionDto {
  @ApiProperty() id!: string;
  @ApiProperty() area!: string;
}

/** Quién puede cambiarlos lo decide el servicio: dos permisos distintos lo habilitan. */
@ApiTags('centros de costo')
@Controller('centros-costo')
export class CentrosController {
  constructor(private readonly centros: CentrosService) {}

  @Get()
  @RequiereModulo('configuracion')
  @ApiOkResponse({ type: [CentroVistaDto] })
  listar(@Acceso() acceso: ContextoAcceso): Promise<VistaCentro[]> {
    return this.centros.listar(acceso);
  }

  @Post()
  @RequiereModulo('configuracion')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: CentroDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.centros.crear(acceso, datos, clave, origenDe(peticion)) };
  }

  @Put(':id')
  @HttpCode(204)
  @RequiereModulo('configuracion')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('centro_costo') id: string,
    @Body() { version, ...datos }: CentroEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.centros.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequiereModulo('configuracion')
  @ApiNoContentResponse()
  eliminar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('centro_costo') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.centros.eliminar(acceso, id, origenDe(peticion));
  }
}
