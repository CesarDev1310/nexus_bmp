/** HU-030. */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import {
  ActivosService,
  type DetalleActivo,
  type VistaActivo,
} from '../application/activos.service';
import { type AccionActivo, ACCIONES_ACTIVO } from '../domain/activo';
import {
  ActivoDetalleDto,
  ActivoDto,
  ActivoEdicionDto,
  ActivoVistaDto,
  CambioActivoDto,
  CriteriosActivoDto,
  MantenimientoDto,
  ReferenciaInventarioDto,
} from './dto';

const datosDe = ({ codigo, descripcion, serie, ubicacion }: ActivoDto) => ({
  codigo,
  descripcion,
  serie: serie ?? '',
  ubicacion: ubicacion ?? '',
});

@ApiTags('activos')
@Controller('activos')
export class ActivosController {
  constructor(private readonly activos: ActivosService) {}

  @Get()
  @Requiere('inventario', 'consultar')
  @RespuestaPaginada(ActivoVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosActivoDto,
  ): Promise<Pagina<VistaActivo>> {
    return this.activos.listar(acceso, filtro, { pagina, tamano });
  }

  @Get('responsables')
  @Requiere('inventario', 'editar')
  @ApiOkResponse({ type: [ReferenciaInventarioDto] })
  responsables(@Acceso() acceso: ContextoAcceso): Promise<ReferenciaInventarioDto[]> {
    return this.activos.responsables(acceso);
  }

  @Get(':id')
  @Requiere('inventario', 'consultar')
  @ApiOkResponse({ type: ActivoDetalleDto })
  detalle(@Acceso() acceso: ContextoAcceso, @IdRuta('activo') id: string): Promise<DetalleActivo> {
    return this.activos.detalle(acceso, id);
  }

  @Post()
  @Requiere('inventario', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: ActivoDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const origen = origenDe(peticion);
    return { id: await this.activos.crear(acceso, datosDe(datos), clave, origen) };
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('inventario', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('activo') id: string,
    @Body() datos: ActivoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.activos.editar(acceso, id, datos.version, datosDe(datos), origenDe(peticion));
  }

  @Post(':id/mantenimientos')
  @Requiere('inventario', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async mantenimiento(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('activo') id: string,
    @Body() datos: MantenimientoDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const origen = origenDe(peticion);
    const mantenimiento = {
      tipo: datos.tipo,
      fecha: datos.fecha,
      detalle: datos.detalle,
      costo: datos.costo,
    };
    return {
      id: await this.activos.registrarMantenimiento(acceso, id, mantenimiento, clave, origen),
    };
  }

  /** asignar, devolver, mantenimiento, finalizar o baja. */
  @Post(':id/:accion')
  @HttpCode(204)
  @Requiere('inventario', 'editar')
  @ApiNoContentResponse()
  cambiar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('activo') id: string,
    @Param('accion') accion: AccionActivo,
    @Body() datos: CambioActivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    if (!ACCIONES_ACTIVO.includes(accion)) throw new RecursoNoEncontrado('activo', id);
    return this.activos.cambiar(
      acceso,
      id,
      datos.version,
      accion,
      { responsableId: datos.responsableId ?? null, comentario: datos.comentario ?? '' },
      origenDe(peticion),
    );
  }
}
