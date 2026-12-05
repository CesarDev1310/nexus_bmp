import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere, RequiereModulo } from '../../accesos';
import { type Simulacion, TiposService, type VistaTipo } from '../application/tipos.service';
import {
  FlujoDto,
  SimulacionDto,
  SimulacionVistaDto,
  TipoDto,
  TipoEdicionDto,
  TipoVistaDto,
} from './dto';

@ApiTags('tipos de solicitud')
@Controller('tipos-solicitud')
export class TiposController {
  constructor(private readonly tipos: TiposService) {}

  @Get()
  @RequiereModulo('solicitudes')
  @RespuestaPaginada(TipoVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaTipo>> {
    return this.tipos.listar(acceso, consulta);
  }

  @Get(':id')
  @RequiereModulo('solicitudes')
  @ApiOkResponse({ type: TipoVistaDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tipo_solicitud') id: string,
  ): Promise<VistaTipo> {
    return this.tipos.detalle(acceso, id);
  }

  @Post()
  @Requiere('configuracion', 'crear')
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: TipoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.tipos.crear(acceso, datos, origenDe(peticion)) };
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tipo_solicitud') id: string,
    @Body() { version, ...datos }: TipoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.tipos.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Put(':id/flujo')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  activarFlujo(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tipo_solicitud') id: string,
    @Body() datos: FlujoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    const { version, etapas, rutas = [] } = datos;
    return this.tipos.activarFlujo(acceso, id, version, { etapas, rutas }, origenDe(peticion));
  }

  /** HU-060 CA5: no cambia nada. */
  @Post(':id/flujo/simular')
  @HttpCode(200)
  @Requiere('configuracion', 'editar')
  @ApiOkResponse({ type: SimulacionVistaDto })
  simular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tipo_solicitud') id: string,
    @Body() { rutas = [], ...datos }: SimulacionDto,
  ): Promise<Simulacion> {
    return this.tipos.simular(acceso, id, { ...datos, rutas });
  }
}
