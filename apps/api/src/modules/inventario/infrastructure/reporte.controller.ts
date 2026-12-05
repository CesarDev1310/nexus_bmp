/** HU-085. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  type StreamableFile,
} from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import {
  ExportacionesService,
  type Formato,
  responderExportacion,
  TIPO_ARCHIVO,
} from '../../exportaciones';
import {
  type OpcionesReporte,
  ReporteInventarioService,
} from '../application/reporte-inventario.service';
import {
  ExportacionActivosDto,
  ExportacionExistenciasDto,
  ExportacionMovimientosDto,
  OpcionesReporteDto,
} from './dto';

type Respuesta = Promise<StreamableFile | { exportacionId: string; filas: number }>;

@ApiTags('inventario')
@Controller('inventario/reporte')
export class ReporteInventarioController {
  constructor(
    private readonly reporte: ReporteInventarioService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get('filtros')
  @Requiere('inventario', 'consultar')
  @ApiOkResponse({ type: OpcionesReporteDto })
  filtros(@Acceso() acceso: ContextoAcceso): Promise<OpcionesReporte> {
    return this.reporte.opciones(acceso);
  }

  @Post('existencias/exportar')
  @HttpCode(200)
  @Requiere('inventario', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  existencias(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionExistenciasDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Respuesta {
    return this.exportar(acceso, 'existencias', formato, criterios, peticion, respuesta);
  }

  @Post('movimientos/exportar')
  @HttpCode(200)
  @Requiere('inventario', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  movimientos(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionMovimientosDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Respuesta {
    return this.exportar(acceso, 'movimientos', formato, criterios, peticion, respuesta);
  }

  @Post('activos/exportar')
  @HttpCode(200)
  @Requiere('inventario', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  activos(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionActivosDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Respuesta {
    return this.exportar(acceso, 'activos', formato, criterios, peticion, respuesta);
  }

  private async exportar(
    acceso: ContextoAcceso,
    origen: string,
    formato: Formato,
    criterios: object,
    peticion: Peticion,
    respuesta: Response,
  ): Respuesta {
    const pedido = await this.exportaciones.pedir(
      acceso,
      origen,
      formato,
      { criterios },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, origen, respuesta);
  }
}
