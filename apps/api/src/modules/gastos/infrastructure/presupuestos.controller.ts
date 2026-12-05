import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { ExportacionesService, responderExportacion, TIPO_ARCHIVO } from '../../exportaciones';
import { type Presupuestos, PresupuestosService } from '../application/presupuestos.service';
import {
  CriteriosPresupuestoDto,
  EventoPresupuestoDto,
  ExportacionPresupuestosDto,
  PresupuestoAprobacionDto,
  PresupuestoCambioDto,
  PresupuestoNuevoDto,
  PresupuestosDto,
  UmbralesDto,
} from './dto';

@ApiTags('presupuestos')
@Controller('presupuestos')
export class PresupuestosController {
  constructor(
    private readonly presupuestos: PresupuestosService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get()
  @Requiere('gastos', 'consultar')
  @ApiOkResponse({ type: PresupuestosDto })
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() filtro: CriteriosPresupuestoDto,
  ): Promise<Presupuestos> {
    return this.presupuestos.listar(acceso, filtro);
  }

  @Get(':id/historial')
  @Requiere('gastos', 'consultar')
  @ApiOkResponse({ type: [EventoPresupuestoDto] })
  historial(@Acceso() acceso: ContextoAcceso, @IdRuta('presupuesto') id: string) {
    return this.presupuestos.historial(acceso, id);
  }

  @Post()
  @Requiere('gastos', 'crear')
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: PresupuestoNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.presupuestos.crear(acceso, datos, origenDe(peticion)) };
  }

  @Put('umbrales')
  @HttpCode(204)
  @Requiere('gastos', 'editar')
  @ApiNoContentResponse()
  umbrales(
    @Acceso() acceso: ContextoAcceso,
    @Body() { umbrales }: UmbralesDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.presupuestos.configurarUmbrales(acceso, umbrales, origenDe(peticion));
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('gastos', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('presupuesto') id: string,
    @Body() { version, monto }: PresupuestoCambioDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.presupuestos.editar(acceso, id, version, monto, origenDe(peticion));
  }

  @Post(':id/reemplazo')
  @Requiere('gastos', 'crear')
  @ApiCreatedResponse()
  async reemplazar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('presupuesto') id: string,
    @Body() { version, monto }: PresupuestoCambioDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const nuevo = await this.presupuestos.reemplazar(
      acceso,
      id,
      version,
      monto,
      origenDe(peticion),
    );
    return { id: nuevo };
  }

  @Post(':id/aprobacion')
  @HttpCode(204)
  @Requiere('gastos', 'aprobar')
  @ApiNoContentResponse()
  aprobar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('presupuesto') id: string,
    @Body() { version }: PresupuestoAprobacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.presupuestos.aprobar(acceso, id, version, origenDe(peticion));
  }

  @Post('exportar')
  @HttpCode(200)
  @Requiere('gastos', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionPresupuestosDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const pedido = await this.exportaciones.pedir(
      acceso,
      'presupuestos',
      formato,
      { criterios },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'presupuestos', respuesta);
  }
}
