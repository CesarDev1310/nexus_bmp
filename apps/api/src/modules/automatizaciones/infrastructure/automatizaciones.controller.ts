import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { ReglasService } from '../application/reglas.service';
import type { Ejecucion, Regla } from '../application/repositorio';
import {
  CriteriosEjecucionDto,
  EjecucionDto,
  ReglaDto,
  ReglaEdicionDto,
  ReglaVistaDto,
} from './dto';

/** HU-038 y HU-039: lo gestiona quien administra la empresa. */
@ApiTags('automatizaciones')
@Controller('automatizaciones')
export class AutomatizacionesController {
  constructor(private readonly reglas: ReglasService) {}

  @Get('reglas')
  @Requiere('configuracion', 'editar')
  @ApiOkResponse({ type: [ReglaVistaDto] })
  listar(@Acceso() acceso: ContextoAcceso): Promise<Regla[]> {
    return this.reglas.listar(acceso);
  }

  @Post('reglas')
  @Requiere('configuracion', 'editar')
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: ReglaDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.reglas.crear(acceso, datos, origenDe(peticion)) };
  }

  @Put('reglas/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('automatizacion') id: string,
    @Body() { version, ...datos }: ReglaEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.reglas.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Get('ejecuciones')
  @Requiere('configuracion', 'editar')
  @RespuestaPaginada(EjecucionDto)
  ejecuciones(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosEjecucionDto,
  ): Promise<Pagina<Ejecucion>> {
    return this.reglas.ejecuciones(acceso, filtro, { pagina, tamano });
  }

  @Post('ejecuciones/:id/reintento')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  reintentar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('ejecucion') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.reglas.reintentar(acceso, id, origenDe(peticion));
  }
}
