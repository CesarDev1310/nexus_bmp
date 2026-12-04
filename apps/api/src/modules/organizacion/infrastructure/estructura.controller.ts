import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { EstructuraService } from '../application/estructura.service';
import {
  AreaDto,
  AreaEdicionDto,
  AreaNuevaDto,
  CargoDto,
  CargoEdicionDto,
  CargoNuevoDto,
} from './dto';

@ApiTags('organizacion')
@Controller()
export class EstructuraController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get('areas')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: [AreaDto] })
  areas(@Acceso() acceso: ContextoAcceso): Promise<AreaDto[]> {
    return this.estructura.areas(acceso);
  }

  @Post('areas')
  @Requiere('configuracion', 'crear')
  @ApiCreatedResponse()
  async crearArea(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: AreaNuevaDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.estructura.crearArea(acceso, datos, origenDe(peticion)) };
  }

  @Put('areas/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editarArea(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('area') id: string,
    @Body() { version, ...datos }: AreaEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.estructura.editarArea(acceso, id, version, datos, origenDe(peticion));
  }

  @Get('cargos')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: [CargoDto] })
  cargos(@Acceso() acceso: ContextoAcceso): Promise<CargoDto[]> {
    return this.estructura.cargos(acceso);
  }

  @Post('cargos')
  @Requiere('configuracion', 'crear')
  @ApiCreatedResponse()
  async crearCargo(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: CargoNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.estructura.crearCargo(acceso, datos, origenDe(peticion)) };
  }

  @Put('cargos/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editarCargo(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('cargo') id: string,
    @Body() { version, ...datos }: CargoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.estructura.editarCargo(acceso, id, version, datos, origenDe(peticion));
  }
}
