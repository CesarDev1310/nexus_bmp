/**
 * API pública, versión 1 (HU-068). Sus respuestas son un contrato: se agregan campos, no se
 * quitan ni cambian (ver `docs/api-publica.md`).
 */
import { createHash } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiTags } from '@nestjs/swagger';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { AutenticaConCredencial, origenDe } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso } from '../../accesos';
import { Publico } from '../../identidad';
import { MovimientosService } from '../../inventario';
import { ConsultasService } from '../../solicitudes';
import { TareasService } from '../../tareas';
import { Alcance, AnotarLlamada, CredencialGuard, type PeticionPublica } from './credencial.guard';
import {
  ConsultaPublicaDto,
  ExistenciaPublicaDto,
  SolicitudPublicaDto,
  TareaPublicaDto,
  TareaPublicaNuevaDto,
} from './dto.publico';

@ApiTags('publico')
@ApiBearerAuth('credencial')
@Controller('publico')
@Publico()
@AutenticaConCredencial()
@UseGuards(CredencialGuard)
@UseInterceptors(AnotarLlamada)
export class PublicoController {
  constructor(
    private readonly solicitudes: ConsultasService,
    private readonly tareas: TareasService,
    private readonly movimientos: MovimientosService,
  ) {}

  @Get('solicitudes')
  @Alcance('solicitudes.consultar')
  @RespuestaPaginada(SolicitudPublicaDto)
  async listarSolicitudes(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: ConsultaPublicaDto,
  ): Promise<Pagina<SolicitudPublicaDto>> {
    const resultado = await this.solicitudes.listar(acceso, {}, 'reciente', consulta);
    return {
      ...resultado,
      elementos: resultado.elementos.map((s) => ({
        id: s.id,
        codigo: s.codigo,
        asunto: s.asunto,
        tipo: s.tipo,
        estado: s.estado,
        solicitante: s.solicitante,
        area: s.area,
        importe: s.importe,
        moneda: s.moneda,
        fechaCreacion: s.fechaCreacion,
        fechaEnvio: s.fechaEnvio,
      })),
    };
  }

  @Get('tareas')
  @Alcance('tareas.consultar')
  @RespuestaPaginada(TareaPublicaDto)
  async listarTareas(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: ConsultaPublicaDto,
  ): Promise<Pagina<TareaPublicaDto>> {
    const resultado = await this.tareas.listar(acceso, {}, consulta);
    return {
      ...resultado,
      elementos: resultado.elementos.map((t) => ({
        id: t.id,
        titulo: t.titulo,
        descripcion: t.descripcion,
        prioridad: t.prioridad,
        estado: t.estado,
        fechaLimite: t.fechaLimite,
        responsable: t.responsable,
        area: t.area,
        fechaCreacion: t.fechaCreacion,
      })),
    };
  }

  @Post('tareas')
  @Alcance('tareas.crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crearTarea(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: TareaPublicaNuevaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: PeticionPublica,
  ): Promise<{ id: string }> {
    // La clave del cliente es propia de su credencial.
    const propia = clave
      ? createHash('sha256').update(`${peticion.credencialId}:${clave}`).digest('hex')
      : undefined;
    const id = await this.tareas.crear(
      acceso,
      {
        titulo: datos.titulo,
        descripcion: datos.descripcion ?? '',
        prioridad: datos.prioridad,
        fechaLimite: datos.fechaLimite,
        responsableId: datos.responsableId ?? null,
        areaId: datos.areaId ?? null,
      },
      { entidadTipo: null, entidadId: null },
      propia,
      origenDe(peticion),
    );
    return { id };
  }

  @Get('inventario/existencias')
  @Alcance('inventario.consultar')
  @RespuestaPaginada(ExistenciaPublicaDto)
  async existencias(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: ConsultaPublicaDto,
  ): Promise<Pagina<ExistenciaPublicaDto>> {
    const resultado = await this.movimientos.existencias(acceso, {}, consulta);
    return {
      ...resultado,
      elementos: resultado.elementos.map((x) => ({
        sku: x.sku,
        producto: x.producto,
        unidad: x.unidad,
        almacen: x.almacen,
        cantidad: x.cantidad,
        minimo: x.minimo,
        maximo: x.maximo,
      })),
    };
  }
}
