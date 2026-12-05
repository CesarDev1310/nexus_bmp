import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { ExportacionesService, responderExportacion, TIPO_ARCHIVO } from '../../exportaciones';
import {
  type DetalleGasto,
  type DetalleRendicion,
  GastosService,
  type IndicadoresGasto,
  type Opciones,
  type VistaGasto,
} from '../application/gastos.service';
import {
  AnulacionGastoDto,
  CriteriosGastoDto,
  ExportacionGastosDto,
  GastoDetalleDto,
  GastoVistaDto,
  IndicadoresGastoDto,
  OpcionesGastoDto,
  PeriodoDto,
  RendiblesDto,
  RendicionDetalleDto,
} from './dto';

@ApiTags('gastos')
@Controller('gastos')
export class GastosController {
  constructor(
    private readonly gastos: GastosService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get()
  @Requiere('gastos', 'consultar')
  @RespuestaPaginada(GastoVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosGastoDto,
  ): Promise<Pagina<VistaGasto>> {
    return this.gastos.listar(acceso, filtro, { pagina, tamano });
  }

  @Get('opciones')
  @Requiere('gastos', 'consultar')
  @ApiOkResponse({ type: OpcionesGastoDto })
  opciones(@Acceso() acceso: ContextoAcceso): Promise<Opciones> {
    return this.gastos.opciones(acceso);
  }

  @Get('indicadores')
  @Requiere('gastos', 'consultar')
  @ApiOkResponse({ type: IndicadoresGastoDto })
  indicadores(
    @Acceso() acceso: ContextoAcceso,
    @Query() periodo: PeriodoDto,
  ): Promise<IndicadoresGasto> {
    return this.gastos.indicadores(acceso, periodo);
  }

  @Get('rendibles')
  @Requiere('gastos', 'crear')
  @ApiOkResponse({ type: [GastoVistaDto] })
  rendibles(
    @Acceso() acceso: ContextoAcceso,
    @Query() { rendicionId }: RendiblesDto,
  ): Promise<VistaGasto[]> {
    return this.gastos.rendibles(acceso, rendicionId);
  }

  /** Como el gasto: la ve quien ve su solicitud. */
  @Get('rendiciones/:id')
  @Requiere('solicitudes', 'consultar')
  @ApiOkResponse({ type: RendicionDetalleDto })
  rendicion(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('rendicion') id: string,
  ): Promise<DetalleRendicion> {
    return this.gastos.rendicion(acceso, id);
  }

  /** Quien tiene que decidirlo lo lee aunque no gestione gastos: manda la solicitud. */
  @Get(':id')
  @Requiere('solicitudes', 'consultar')
  @ApiOkResponse({ type: GastoDetalleDto })
  detalle(@Acceso() acceso: ContextoAcceso, @IdRuta('gasto') id: string): Promise<DetalleGasto> {
    return this.gastos.detalle(acceso, id);
  }

  @Post('exportar')
  @HttpCode(200)
  @Requiere('gastos', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionGastosDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const pedido = await this.exportaciones.pedir(
      acceso,
      'gastos',
      formato,
      { criterios },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'gastos', respuesta);
  }

  @Post(':id/anulacion')
  @HttpCode(204)
  @Requiere('gastos', 'consultar')
  @ApiNoContentResponse()
  anular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('gasto') id: string,
    @Body() { version, motivo }: AnulacionGastoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.gastos.anular(acceso, id, version, motivo, origenDe(peticion));
  }
}
