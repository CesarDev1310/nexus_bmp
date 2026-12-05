import { Body, Controller, Get, Headers, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import {
  type ComparacionCotizaciones,
  CotizacionesService,
  type SolicitudCotizable,
} from '../application/cotizaciones.service';
import {
  ComparacionCotizacionesDto,
  CotizacionNuevaDto,
  CriteriosCotizacionDto,
  EleccionDto,
  RespuestaCotizacionDto,
  SolicitudCotizableDto,
} from './dto';

@ApiTags('cotizaciones')
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(private readonly cotizaciones: CotizacionesService) {}

  @Get('solicitudes')
  @Requiere('compras', 'consultar')
  @ApiOkResponse({ type: [SolicitudCotizableDto] })
  solicitudes(@Acceso() acceso: ContextoAcceso): Promise<SolicitudCotizable[]> {
    return this.cotizaciones.solicitudes(acceso);
  }

  @Get()
  @Requiere('compras', 'consultar')
  @ApiOkResponse({ type: ComparacionCotizacionesDto })
  comparar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { solicitudId }: CriteriosCotizacionDto,
  ): Promise<ComparacionCotizaciones> {
    return this.cotizaciones.deSolicitud(acceso, solicitudId);
  }

  @Post()
  @Requiere('compras', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async solicitar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { solicitudId, proveedorId }: CotizacionNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const id = await this.cotizaciones.solicitar(
      acceso,
      solicitudId,
      proveedorId,
      clave,
      origenDe(peticion),
    );
    return { id };
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('compras', 'editar')
  @ApiNoContentResponse()
  registrar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('cotizacion') id: string,
    @Body() { version, ...datos }: RespuestaCotizacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cotizaciones.registrar(acceso, id, version, datos, origenDe(peticion));
  }

  @Post(':id/eleccion')
  @HttpCode(204)
  @Requiere('compras', 'editar')
  @ApiNoContentResponse()
  elegir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('cotizacion') id: string,
    @Body() { version, justificacion }: EleccionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cotizaciones.elegir(acceso, id, version, justificacion ?? '', origenDe(peticion));
  }
}
