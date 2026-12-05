/** HU-028 y HU-029. */
import { Body, Controller, Get, Headers, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { CatalogoInventarioService, type DetalleProducto } from '../application/catalogo.service';
import { MovimientosService, type VistaAsiento } from '../application/movimientos.service';
import type { Almacen, Existencia, Producto } from '../application/repositorio-inventario';
import {
  AlmacenDto,
  AlmacenEdicionDto,
  AlmacenVistaDto,
  AsientoDto,
  CriteriosExistenciaDto,
  CriteriosKardexDto,
  CriteriosProductoDto,
  ExistenciaDto,
  LimitesDto,
  MovimientoNuevoDto,
  ProductoDetalleDto,
  ProductoDto,
  ProductoEdicionDto,
  ProductoVistaDto,
  ReversionDto,
} from './dto';

const datosDe = ({ sku, nombre, categoria, unidad, decimales, activo }: ProductoDto) => ({
  sku,
  nombre,
  categoria: categoria ?? '',
  unidad,
  decimales,
  activo,
});

@ApiTags('inventario')
@Controller('inventario')
export class InventarioController {
  constructor(
    private readonly catalogo: CatalogoInventarioService,
    private readonly movimientos: MovimientosService,
  ) {}

  @Get('almacenes')
  @Requiere('inventario', 'consultar')
  @ApiOkResponse({ type: [AlmacenVistaDto] })
  almacenes(@Acceso() acceso: ContextoAcceso): Promise<Almacen[]> {
    return this.catalogo.almacenes(acceso);
  }

  @Post('almacenes')
  @Requiere('inventario', 'crear')
  @ApiCreatedResponse()
  async crearAlmacen(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: AlmacenDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.catalogo.crearAlmacen(acceso, datos, origenDe(peticion)) };
  }

  @Put('almacenes/:id')
  @HttpCode(204)
  @Requiere('inventario', 'editar')
  @ApiNoContentResponse()
  editarAlmacen(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('almacen') id: string,
    @Body() { version, ...datos }: AlmacenEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.catalogo.editarAlmacen(acceso, id, version, datos, origenDe(peticion));
  }

  @Get('productos')
  @Requiere('inventario', 'consultar')
  @RespuestaPaginada(ProductoVistaDto)
  productos(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosProductoDto,
  ): Promise<Pagina<Producto>> {
    return this.catalogo.productos(acceso, filtro, { pagina, tamano });
  }

  @Get('productos/:id')
  @Requiere('inventario', 'consultar')
  @ApiOkResponse({ type: ProductoDetalleDto })
  producto(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('producto') id: string,
  ): Promise<DetalleProducto> {
    return this.catalogo.producto(acceso, id);
  }

  @Post('productos')
  @Requiere('inventario', 'crear')
  @ApiCreatedResponse()
  async crearProducto(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: ProductoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.catalogo.crearProducto(acceso, datosDe(datos), origenDe(peticion)) };
  }

  @Put('productos/:id')
  @HttpCode(204)
  @Requiere('inventario', 'editar')
  @ApiNoContentResponse()
  editarProducto(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('producto') id: string,
    @Body() datos: ProductoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    const origen = origenDe(peticion);
    return this.catalogo.editarProducto(acceso, id, datos.version, datosDe(datos), origen);
  }

  @Put('productos/:id/limites/:almacenId')
  @HttpCode(204)
  @Requiere('inventario', 'editar')
  @ApiNoContentResponse()
  limites(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('producto') id: string,
    @IdRuta('almacen', 'almacenId') almacenId: string,
    @Body() { minimo, maximo }: LimitesDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    const origen = origenDe(peticion);
    return this.catalogo.fijarLimites(acceso, id, almacenId, { minimo, maximo }, origen);
  }

  @Get('existencias')
  @Requiere('inventario', 'consultar')
  @RespuestaPaginada(ExistenciaDto)
  existencias(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosExistenciaDto,
  ): Promise<Pagina<Existencia>> {
    return this.movimientos.existencias(acceso, filtro, { pagina, tamano });
  }

  @Get('movimientos')
  @Requiere('inventario', 'consultar')
  @RespuestaPaginada(AsientoDto)
  kardex(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, productoId, almacenId, tipo, desde, hasta }: CriteriosKardexDto,
  ): Promise<Pagina<VistaAsiento>> {
    const filtro = { productoId, almacenId, tipo, desde, hasta };
    return this.movimientos.kardex(acceso, filtro, { pagina, tamano });
  }

  @Post('movimientos')
  @Requiere('inventario', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async registrar(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: MovimientoNuevoDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ operacionId: string }> {
    const movimiento = {
      tipo: datos.tipo,
      productoId: datos.productoId,
      almacenId: datos.almacenId,
      destinoId: datos.destinoId ?? null,
      cantidad: datos.cantidad,
      sentido: datos.sentido ?? null,
      motivo: datos.motivo,
    };
    const origen = origenDe(peticion);
    return { operacionId: await this.movimientos.registrar(acceso, movimiento, clave, origen) };
  }

  @Post('movimientos/:id/revertir')
  @Requiere('inventario', 'editar')
  @ApiCreatedResponse()
  async revertir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('movimiento') id: string,
    @Body() { motivo }: ReversionDto,
    @Req() peticion: Peticion,
  ): Promise<{ operacionId: string }> {
    return {
      operacionId: await this.movimientos.revertir(acceso, id, motivo, origenDe(peticion)),
    };
  }
}
