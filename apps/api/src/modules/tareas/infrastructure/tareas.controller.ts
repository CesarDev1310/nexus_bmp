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
  type DatosTarea,
  type DetalleTarea,
  type OpcionesTarea,
  TareasService,
  type VistaTarea,
} from '../application/tareas.service';
import type { AccionTarea } from '../domain/tarea';
import {
  ComentarioTareaDto,
  CriteriosTareaDto,
  ExportacionTareasDto,
  OpcionesTareaDto,
  TareaDetalleDto,
  TareaDto,
  TareaEdicionDto,
  TareaNuevaDto,
  TareaVistaDto,
  VersionTareaDto,
} from './dto';

const datosDe = (d: TareaDto): DatosTarea => ({
  titulo: d.titulo,
  descripcion: d.descripcion ?? '',
  prioridad: d.prioridad,
  fechaLimite: d.fechaLimite,
  responsableId: d.responsableId ?? null,
  areaId: d.areaId ?? null,
});

@ApiTags('tareas')
@Controller('tareas')
export class TareasController {
  constructor(
    private readonly tareas: TareasService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get()
  @Requiere('tareas', 'consultar')
  @RespuestaPaginada(TareaVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosTareaDto,
  ): Promise<Pagina<VistaTarea>> {
    return this.tareas.listar(acceso, filtro, { pagina, tamano });
  }

  @Get('opciones')
  @Requiere('tareas', 'consultar')
  @ApiOkResponse({ type: OpcionesTareaDto })
  opciones(@Acceso() acceso: ContextoAcceso): Promise<OpcionesTarea> {
    return this.tareas.opciones(acceso);
  }

  @Get(':id')
  @Requiere('tareas', 'consultar')
  @ApiOkResponse({ type: TareaDetalleDto })
  detalle(@Acceso() acceso: ContextoAcceso, @IdRuta('tarea') id: string): Promise<DetalleTarea> {
    return this.tareas.detalle(acceso, id);
  }

  @Post()
  @Requiere('tareas', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: TareaNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const asociacion = {
      entidadTipo: datos.entidadTipo ?? null,
      entidadId: datos.entidadId ?? null,
    };
    const origen = origenDe(peticion);
    return { id: await this.tareas.crear(acceso, datosDe(datos), asociacion, clave, origen) };
  }

  @Post('exportar')
  @HttpCode(200)
  @Requiere('tareas', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...criterios }: ExportacionTareasDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const pedido = await this.exportaciones.pedir(
      acceso,
      'tareas',
      formato,
      { criterios },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'tareas', respuesta);
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() datos: TareaEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    const origen = origenDe(peticion);
    return this.tareas.editar(acceso, id, datos.version, datosDe(datos), origen);
  }

  @Post(':id/tomar')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  tomar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { version }: VersionTareaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.tareas.tomar(acceso, id, version, origenDe(peticion));
  }

  @Post(':id/iniciar')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  iniciar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { version }: VersionTareaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(acceso, id, version, 'iniciar', peticion);
  }

  @Post(':id/completar')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  completar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { version }: VersionTareaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(acceso, id, version, 'completar', peticion);
  }

  @Post(':id/reabrir')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  reabrir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { version }: VersionTareaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(acceso, id, version, 'reabrir', peticion);
  }

  /** La cancela quien la creó o quien puede eliminar tareas de su ámbito. */
  @Post(':id/cancelar')
  @HttpCode(204)
  @Requiere('tareas', 'consultar')
  @ApiNoContentResponse()
  cancelar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { version }: VersionTareaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(acceso, id, version, 'cancelar', peticion);
  }

  @Post(':id/comentarios')
  @HttpCode(204)
  @Requiere('tareas', 'editar')
  @ApiNoContentResponse()
  comentar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('tarea') id: string,
    @Body() { texto }: ComentarioTareaDto,
  ): Promise<void> {
    return this.tareas.comentar(acceso, id, texto);
  }

  private cambiar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    accion: AccionTarea,
    peticion: Peticion,
  ): Promise<void> {
    return this.tareas.cambiarEstado(acceso, id, version, accion, origenDe(peticion));
  }
}
