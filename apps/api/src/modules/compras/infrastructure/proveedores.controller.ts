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
import { ProveedoresService, type VistaProveedor } from '../application/proveedores.service';
import { CriteriosProveedorDto, ProveedorDto, ProveedorEdicionDto, ProveedorVistaDto } from './dto';

@ApiTags('proveedores')
@Controller('proveedores')
export class ProveedoresController {
  constructor(private readonly proveedores: ProveedoresService) {}

  @Get()
  @Requiere('compras', 'consultar')
  @RespuestaPaginada(ProveedorVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosProveedorDto,
  ): Promise<Pagina<VistaProveedor>> {
    return this.proveedores.listar(acceso, filtro, { pagina, tamano });
  }

  @Get(':id')
  @Requiere('compras', 'consultar')
  @ApiOkResponse({ type: ProveedorVistaDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('proveedor') id: string,
  ): Promise<VistaProveedor> {
    return this.proveedores.detalle(acceso, id);
  }

  @Post()
  @Requiere('compras', 'crear')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: ProveedorDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.proveedores.crear(acceso, datos, clave, origenDe(peticion)) };
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('compras', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('proveedor') id: string,
    @Body() { version, ...datos }: ProveedorEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.proveedores.editar(acceso, id, version, datos, origenDe(peticion));
  }
}
