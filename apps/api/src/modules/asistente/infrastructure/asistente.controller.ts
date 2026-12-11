import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, ConAcceso, type ContextoAcceso, Requiere } from '../../accesos';
import { AnomaliasService, type VistaAnomalia } from '../application/anomalias.service';
import {
  AsistenteService,
  type EstadoAsistente,
  type ObjetoResumen,
  type RespuestaAsistente,
} from '../application/asistente.service';
import { InteraccionesService, type VistaInteraccion } from '../application/interacciones.service';
import {
  AnomaliaDto,
  ConfiguracionIADto,
  ConsultaDto,
  CriteriosAnomaliaDto,
  CriteriosInteraccionDto,
  EstadoIADto,
  InteraccionDto,
  RespuestaDto,
  ResumenDto,
  RevisionAnomaliaDto,
} from './dto';

/**
 * HU-044: consultas y resúmenes. Cualquier persona con sesión puede usarlo: cada fuente aplica
 * los permisos de su módulo y la empresa decide si el asistente está encendido.
 */
@ApiTags('asistente')
@Controller('ia')
export class AsistenteController {
  constructor(
    private readonly asistente: AsistenteService,
    private readonly interacciones: InteraccionesService,
  ) {}

  @Get('estado')
  @ConAcceso()
  @ApiOkResponse({ type: EstadoIADto })
  estado(@Acceso() acceso: ContextoAcceso): Promise<EstadoAsistente> {
    return this.asistente.estado(acceso);
  }

  @Put('configuracion')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  configurar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { habilitado }: ConfiguracionIADto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.asistente.configurar(acceso, habilitado, origenDe(peticion));
  }

  @Post('consultas')
  @HttpCode(200)
  @ConAcceso()
  @ApiOkResponse({ type: RespuestaDto })
  consultar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { pregunta }: ConsultaDto,
    @Req() peticion: Peticion,
  ): Promise<RespuestaAsistente> {
    return this.asistente.consultar(acceso, pregunta, origenDe(peticion));
  }

  @Post('resumenes')
  @HttpCode(200)
  @ConAcceso()
  @ApiOkResponse({ type: RespuestaDto })
  resumir(
    @Acceso() acceso: ContextoAcceso,
    @Body() objeto: ResumenDto,
    @Req() peticion: Peticion,
  ): Promise<RespuestaAsistente> {
    return this.asistente.resumir(acceso, objeto as ObjetoResumen, origenDe(peticion));
  }

  /** Lo que la persona preguntó hace poco. */
  @Get('mis-interacciones')
  @ConAcceso()
  @ApiOkResponse({ type: [InteraccionDto] })
  propias(@Acceso() acceso: ContextoAcceso): Promise<VistaInteraccion[]> {
    return this.interacciones.propias(acceso);
  }
}

/** HU-072 CA2: el registro de interacciones es de quien audita la empresa. */
@ApiTags('asistente')
@Controller('ia/interacciones')
export class InteraccionesController {
  constructor(private readonly interacciones: InteraccionesService) {}

  @Get()
  @Requiere('auditoria', 'consultar')
  @RespuestaPaginada(InteraccionDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, buscar: _buscar, ...filtro }: CriteriosInteraccionDto,
    @Req() peticion: Peticion,
  ): Promise<Pagina<VistaInteraccion>> {
    return this.interacciones.listar(acceso, filtro, { pagina, tamano }, origenDe(peticion));
  }

  @Get(':id')
  @Requiere('auditoria', 'consultar')
  @ApiOkResponse({ type: InteraccionDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('interaccion_ia') id: string,
    @Req() peticion: Peticion,
  ): Promise<VistaInteraccion> {
    return this.interacciones.detalle(acceso, id, origenDe(peticion));
  }
}

/** HU-045 CA2 y CA3. */
@ApiTags('asistente')
@Controller('ia/anomalias')
export class AnomaliasController {
  constructor(private readonly anomalias: AnomaliasService) {}

  @Get()
  @Requiere('reportes', 'consultar')
  @RespuestaPaginada(AnomaliaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, estado }: CriteriosAnomaliaDto,
  ): Promise<Pagina<VistaAnomalia>> {
    return this.anomalias.listar(acceso, estado, { pagina, tamano });
  }

  @Post('analisis')
  @HttpCode(200)
  @Requiere('reportes', 'consultar')
  @ApiOkResponse()
  analizar(
    @Acceso() acceso: ContextoAcceso,
    @Req() peticion: Peticion,
  ): Promise<{ nuevas: number }> {
    return this.anomalias.analizarAhora(acceso, origenDe(peticion));
  }

  @Put(':id/revision')
  @HttpCode(204)
  @Requiere('reportes', 'consultar')
  @ApiNoContentResponse()
  revisar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('anomalia') id: string,
    @Body() { version, estado, nota }: RevisionAnomaliaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.anomalias.revisar(
      acceso,
      id,
      version,
      { estado, nota: nota?.trim() ? nota.trim() : null },
      origenDe(peticion),
    );
  }
}
