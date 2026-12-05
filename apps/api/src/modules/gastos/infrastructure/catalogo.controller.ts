import { Body, Controller, Get, Headers, HttpCode, Post, Put, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, RequiereModulo } from '../../accesos';
import { CatalogoGastoService } from '../application/catalogo.service';
import type { ElementoCatalogo } from '../application/repositorios';
import {
  ElementoCatalogoEdicionDto,
  ElementoCatalogoNuevoDto,
  ElementoCatalogoVistaDto,
} from './dto';

/**
 * HU-031 CA1. Lo administra el Administrador, que no registra gastos, o quien los gestiona en
 * toda la empresa: lo comprueba el servicio.
 */
@ApiTags('categorías de gasto')
@Controller('categorias-gasto')
export class CatalogoGastoController {
  constructor(private readonly catalogo: CatalogoGastoService) {}

  @Get()
  @RequiereModulo('gastos')
  @ApiOkResponse({ type: [ElementoCatalogoVistaDto] })
  listar(@Acceso() acceso: ContextoAcceso): Promise<ElementoCatalogo[]> {
    return this.catalogo.listar(acceso);
  }

  @Post()
  @RequiereModulo('gastos')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() { clase, nombre, tipoId, activo }: ElementoCatalogoNuevoDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    const datos = { nombre, tipoId: tipoId ?? null, activo };
    return { id: await this.catalogo.crear(acceso, clase, datos, clave, origenDe(peticion)) };
  }

  @Put(':id')
  @RequiereModulo('gastos')
  @HttpCode(204)
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('catalogo_gasto') id: string,
    @Body() { version, nombre, tipoId, activo }: ElementoCatalogoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    const datos = { nombre, tipoId: tipoId ?? null, activo };
    return this.catalogo.editar(acceso, id, version, datos, origenDe(peticion));
  }
}
