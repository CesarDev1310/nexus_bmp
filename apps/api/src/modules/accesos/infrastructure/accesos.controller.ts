import { Body, Controller, Delete, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import type { ContextoAcceso } from '../application/contexto';
import { RolesService } from '../application/roles.service';
import { Acceso, ConAcceso, Requiere } from './acceso';
import { MiAccesoDto, RolDto, RolEdicionDto, RolNuevoDto } from './dto';

@ApiTags('accesos')
@Controller()
export class AccesosController {
  constructor(private readonly roles: RolesService) {}

  /** Módulos y permisos de la persona; con ellos se arma el menú (HU-002). */
  @Get('mi-acceso')
  @ConAcceso()
  @ApiOkResponse({ type: MiAccesoDto })
  miAcceso(@Acceso() acceso: ContextoAcceso): MiAccesoDto {
    return {
      modulos: acceso.modulos,
      permisos: Object.fromEntries(acceso.efectivos.permisos),
      especiales: [...acceso.efectivos.especiales],
      auditorPuro: acceso.efectivos.auditorPuro,
    };
  }

  @Get('roles')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: [RolDto] })
  listar(@Acceso() acceso: ContextoAcceso): Promise<RolDto[]> {
    return this.roles.listar(acceso);
  }

  @Post('roles')
  @Requiere('configuracion', 'crear')
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: RolNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.roles.crear(acceso, datos, origenDe(peticion)) };
  }

  @Put('roles/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('rol') id: string,
    @Body() { version, ...datos }: RolEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.roles.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'eliminar')
  @ApiNoContentResponse()
  eliminar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('rol') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.roles.eliminar(acceso, id, origenDe(peticion));
  }
}
