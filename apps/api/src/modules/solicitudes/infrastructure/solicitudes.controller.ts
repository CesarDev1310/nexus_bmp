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
import { Acceso, type ContextoAcceso, Requiere, RequiereModulo } from '../../accesos';
import { ExportacionesService, responderExportacion, TIPO_ARCHIVO } from '../../exportaciones';
import { CierreService } from '../application/cierre.service';
import {
  ConsultasService,
  type CriteriosSolicitud,
  type DetalleSolicitud,
  type ElementoLista,
} from '../application/consultas.service';
import { DecisionesService } from '../application/decisiones.service';
import { IndicadoresService } from '../application/indicadores.service';
import { SolicitudesService } from '../application/solicitudes.service';
import type { Resultado } from '../domain/solicitud';
import {
  AnulacionDto,
  BorradorDto,
  CancelacionDto,
  CriteriosDto,
  DecisionDto,
  DetalleSolicitudDto,
  ElementoSolicitudDto,
  ExportacionNuevaDto,
  IndicadoresCriteriosDto,
  IndicadoresDto,
  ModificacionCerradaDto,
  OpcionesDto,
  ReasignacionDto,
  ReenvioDto,
  ResumenCriteriosDto,
  ResumenDto,
  SolicitudNuevaDto,
  VersionDto,
} from './dto';

const REINTENTO = { name: 'Idempotency-Key', required: false };

function criteriosDe({
  pagina: _p,
  tamano: _t,
  orden: _o,
  ...criterios
}: CriteriosDto): CriteriosSolicitud {
  return Object.fromEntries(
    Object.entries(criterios).filter(([, valor]) => valor !== undefined && valor !== ''),
  );
}

@ApiTags('solicitudes')
@Controller('solicitudes')
export class SolicitudesController {
  constructor(
    private readonly solicitudes: SolicitudesService,
    private readonly decisiones: DecisionesService,
    private readonly consultas: ConsultasService,
    private readonly exportaciones: ExportacionesService,
    private readonly cierre: CierreService,
    private readonly indicadores: IndicadoresService,
  ) {}

  @Get()
  @RequiereModulo('solicitudes')
  @RespuestaPaginada(ElementoSolicitudDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: CriteriosDto,
  ): Promise<Pagina<ElementoLista>> {
    return this.consultas.listar(acceso, criteriosDe(consulta), consulta.orden, consulta);
  }

  @Get('resumen')
  @RequiereModulo('solicitudes')
  @ApiOkResponse({ type: ResumenDto })
  resumen(
    @Acceso() acceso: ContextoAcceso,
    @Query() { desde, hasta, areaId, estado }: ResumenCriteriosDto,
  ): Promise<ResumenDto> {
    return this.consultas.resumen(acceso, {
      ...(desde ? { desde } : {}),
      ...(hasta ? { hasta } : {}),
      ...(areaId ? { areaId } : {}),
      ...(estado ? { estado } : {}),
    });
  }

  /** HU-043. */
  @Get('indicadores')
  @Requiere('reportes', 'consultar')
  @ApiOkResponse({ type: IndicadoresDto })
  consultarIndicadores(
    @Acceso() acceso: ContextoAcceso,
    @Query() criterios: IndicadoresCriteriosDto,
  ): Promise<IndicadoresDto> {
    return this.indicadores.consultar(acceso, criterios);
  }

  @Get('opciones')
  @RequiereModulo('solicitudes')
  @ApiOkResponse({ type: OpcionesDto })
  opciones(@Acceso() acceso: ContextoAcceso): Promise<OpcionesDto> {
    return this.consultas.opciones(acceso);
  }

  /** Hasta 5000 filas responde el archivo; por encima, 202 y se genera aparte. */
  @Post('exportar')
  @HttpCode(200)
  @Requiere('solicitudes', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: ExportacionNuevaDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const { formato, ...consulta } = datos;
    const pedido = await this.exportaciones.pedir(
      acceso,
      'solicitudes',
      formato,
      { criterios: criteriosDe(consulta), orden: datos.orden },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'solicitudes', respuesta);
  }

  @Get(':id')
  @RequiereModulo('solicitudes')
  @ApiOkResponse({ type: DetalleSolicitudDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
  ): Promise<DetalleSolicitud> {
    return this.consultas.detalle(acceso, id);
  }

  @Post()
  @Requiere('solicitudes', 'crear')
  @ApiHeader(REINTENTO)
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() { tipoId, ...borrador }: SolicitudNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return {
      id: await this.solicitudes.crear(acceso, tipoId, borrador, clave, origenDe(peticion)),
    };
  }

  @Put(':id')
  @Requiere('solicitudes', 'editar')
  @ApiOkResponse()
  async guardar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, asunto, valores }: BorradorDto,
  ): Promise<{ version: number }> {
    return {
      version: await this.solicitudes.guardar(acceso, id, version, { asunto, valores }),
    };
  }

  @Post(':id/enviar')
  @HttpCode(200)
  @Requiere('solicitudes', 'editar')
  @ApiHeader(REINTENTO)
  @ApiOkResponse()
  enviar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version }: VersionDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ codigo: string }> {
    return this.solicitudes.enviar(acceso, id, version, clave, origenDe(peticion));
  }

  @Post(':id/reenviar')
  @HttpCode(204)
  @Requiere('solicitudes', 'editar')
  @ApiNoContentResponse()
  reenviar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, respuesta }: ReenvioDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.solicitudes.reenviar(acceso, id, version, respuesta, origenDe(peticion));
  }

  @Post(':id/cancelar')
  @HttpCode(204)
  @Requiere('solicitudes', 'editar')
  @ApiNoContentResponse()
  cancelar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, motivo }: CancelacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.solicitudes.cancelar(acceso, id, version, motivo, origenDe(peticion));
  }

  // Sin permiso de rol: lo concede estar asignado a la etapa (D-23).
  @Post(':id/aprobar')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  aprobar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() datos: DecisionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.decidir(acceso, id, 'aprobacion', datos, peticion);
  }

  @Post(':id/rechazar')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  rechazar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() datos: DecisionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.decidir(acceso, id, 'rechazo', datos, peticion);
  }

  @Post(':id/observar')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  observar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() datos: DecisionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.decidir(acceso, id, 'observacion', datos, peticion);
  }

  @Post(':id/cerrar')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  cerrar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version }: VersionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cierre.cerrar(acceso, id, version, origenDe(peticion));
  }

  @Put(':id/cerrada')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  modificarCerrada(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, ...datos }: ModificacionCerradaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cierre.modificar(acceso, id, version, datos, origenDe(peticion));
  }

  @Post(':id/anular')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  anular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, motivo }: AnulacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.decisiones.anular(acceso, id, version, motivo, origenDe(peticion));
  }

  @Post(':id/reasignar')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  reasignar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @Body() { version, aprobadorId, motivo }: ReasignacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.decisiones.reasignar(acceso, id, version, aprobadorId, motivo, origenDe(peticion));
  }

  private decidir(
    acceso: ContextoAcceso,
    id: string,
    resultado: Resultado,
    { version, comentario }: DecisionDto,
    peticion: Peticion,
  ): Promise<void> {
    return this.decisiones.decidir(acceso, id, resultado, version, comentario, origenDe(peticion));
  }
}
