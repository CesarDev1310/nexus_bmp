import { Body, Controller, Delete, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { type EstadoOficina, OficinaService } from '../application/oficina.service';
import { type IdProveedor, PROVEEDORES_OFICINA } from '../application/proveedor-oficina';

class AutorizacionDto {
  @ApiProperty({ enum: PROVEEDORES_OFICINA })
  @IsIn(PROVEEDORES_OFICINA, { message: 'Proveedor desconocido.' })
  proveedor!: IdProveedor;

  @ApiProperty()
  @IsBoolean()
  calendario!: boolean;

  @ApiProperty()
  @IsBoolean()
  correo!: boolean;
}

class RetornoDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  estado!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  codigo!: string;
}

/** HU-049: la conexión de la empresa con su suite de oficina. */
@ApiTags('integraciones')
@Controller('integraciones/oficina')
export class OficinaController {
  constructor(private readonly oficina: OficinaService) {}

  @Get()
  @Requiere('configuracion', 'editar')
  @ApiOkResponse()
  estado(@Acceso() { empresaId }: ContextoAcceso): Promise<EstadoOficina> {
    return this.oficina.estado(empresaId);
  }

  @Post('autorizacion')
  @HttpCode(200)
  @Requiere('configuracion', 'editar')
  @ApiOkResponse()
  autorizar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { proveedor, calendario, correo }: AutorizacionDto,
  ): Promise<{ url: string }> {
    return this.oficina.autorizar(acceso, proveedor, { calendario, correo });
  }

  @Post('retorno')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  completar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { estado, codigo }: RetornoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.oficina.completar(acceso, estado, codigo, origenDe(peticion));
  }

  @Delete()
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  desconectar(@Acceso() acceso: ContextoAcceso, @Req() peticion: Peticion): Promise<void> {
    return this.oficina.desconectar(acceso, origenDe(peticion));
  }
}
