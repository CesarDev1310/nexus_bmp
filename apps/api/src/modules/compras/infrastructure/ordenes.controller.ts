import {
  Body,
  Controller,
  Get,
  Headers,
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
  ApiHeader,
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
  type CompraDisponible,
  type DetalleOrden,
  OrdenesService,
  type VistaOrden,
} from '../application/ordenes.service';
import {
  type FilaCompra,
  type IndicadoresCompra,
  ReporteComprasService,
} from '../application/reporte-compras.service';
import {
  CompraDisponibleDto,
  CriteriosOrdenDto,
  CriteriosReporteCompraDto,
  ExportacionComprasDto,
  FilaCompraDto,
  IndicadoresCompraDto,
  PeriodoCompraDto,
  MotivoDto,
  OrdenDetalleDto,
  OrdenEdicionDto,
  OrdenNuevaDto,
  OrdenVistaDto,
  RecepcionDto,
  VersionDto,
} from './dto';

@ApiTags('órdenes de compra')
@Controller('ordenes-compra')
export class OrdenesController {
  constructor(
    private readonly ordenes: OrdenesService,
    private readonly reporte: ReporteComprasService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get()
  @Requiere('compras', 'consultar')
  @RespuestaPaginada(OrdenVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosOrdenDto,
  ): Promise<Pagina<VistaOrden>> {
    return this.ordenes.listar(acceso, filtro, { pagina, tamano });
  }

  @Get('solicitudes-disponibles')
  @Requiere('compras', 'crear')
  @ApiOkResponse({ type: [CompraDisponibleDto] })
  disponibles(@Acceso() acceso: ContextoAcceso): Promise<CompraDisponible[]> {
    return this.ordenes.disponibles(acceso);
  }

  @Get('indicadores')
  @Requiere('compras', 'consultar')
  @ApiOkResponse({ type: IndicadoresCompraDto })
  indicadores(
    @Acceso() acceso: ContextoAcceso,
    @Query() periodo: PeriodoCompraDto,
  ): Promise<IndicadoresCompra> {
    return this.reporte.indicadores(acceso, periodo);
  }

  @Get('reporte')
  @Requiere('compras', 'consultar')
  @RespuestaPaginada(FilaCompraDto)
  listarReporte(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, buscar: _, ...filtro }: CriteriosReporteCompraDto,
  ): Promise<Pagina<FilaCompra>> {
    return this.reporte.listar(acceso, filtro, { pagina, tamano });
  }

  @Post('reporte/exportar')
  @HttpCode(200)
  @Requiere('compras', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionComprasDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const pedido = await this.exportaciones.pedir(
      acceso,
      'compras',
      formato,
      { criterios },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'compras', respuesta);
  }

  @Get(':id')
  @Requiere('compras', 'consultar')
  @ApiOkResponse({ type: OrdenDetalleDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
  ): Promise<DetalleOrden> {
    return this.ordenes.detalle(acceso, id);
  }

  @Get(':id/pdf')
  @Requiere('compras', 'exportar')
  @ApiProduces('application/pdf')
  @ApiOkResponse()
  async imprimir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    const { nombre, contenido } = await this.ordenes.imprimir(acceso, id, origenDe(peticion));
    return new StreamableFile(contenido, {
      type: 'application/pdf',
      length: contenido.length,
      disposition: `attachment; filename="${nombre}"`,
    });
  }

  @Post()
  @Requiere('compras', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() { solicitudId, ...datos }: OrdenNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const id = await this.ordenes.crear(acceso, solicitudId, datos, clave, origenDe(peticion));
    return { id };
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('compras', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Body() { version, ...datos }: OrdenEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.ordenes.editar(acceso, id, version, datos, origenDe(peticion));
  }

  /** HU-027: la registran compras o almacén; el servicio comprueba quién. */
  @Post(':id/recepciones')
  @Requiere('compras', 'consultar')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async recibir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Body() datos: RecepcionDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const recepcion = await this.ordenes.registrarRecepcion(
      acceso,
      id,
      datos,
      clave,
      origenDe(peticion),
    );
    return { id: recepcion };
  }

  @Post(':id/emision')
  @HttpCode(204)
  @Requiere('compras', 'editar')
  @ApiNoContentResponse()
  emitir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Body() { version }: VersionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.ordenes.emitir(acceso, id, version, origenDe(peticion));
  }

  @Post(':id/anulacion')
  @HttpCode(204)
  @Requiere('compras', 'eliminar')
  @ApiNoContentResponse()
  anular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Body() { version, motivo }: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.ordenes.anular(acceso, id, version, motivo, origenDe(peticion));
  }

  @Post(':id/cierre')
  @HttpCode(204)
  @Requiere('compras', 'eliminar')
  @ApiNoContentResponse()
  cerrar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('orden_compra') id: string,
    @Body() { version, motivo }: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.ordenes.cerrar(acceso, id, version, motivo, origenDe(peticion));
  }
}
