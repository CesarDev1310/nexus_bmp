import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { SesionCuenta, type SesionValidada, SoloPlataforma } from '../../identidad';
import { PlataformaService } from '../application/plataforma.service';
import {
  AdministradorNuevoDto,
  CambioEstadoDto,
  EmpresaDetalleDto,
  EmpresaEdicionDto,
  EmpresaNuevaDto,
  EstadoModuloDto,
  ModulosDto,
} from './dto';
import { vistaEmpresa } from './vistas';
import { MotivoDto } from './motivo.dto';

const IdEmpresa = () => IdRuta('empresa');
const IdAdministrador = () => IdRuta('usuario', 'usuarioId');

@ApiTags('plataforma')
@SoloPlataforma()
@Controller('plataforma/empresas')
export class PlataformaEmpresasController {
  constructor(private readonly plataforma: PlataformaService) {}

  @Get()
  @RespuestaPaginada(EmpresaDetalleDto)
  async listar(@Query() consulta: ConsultaPaginada): Promise<Pagina<EmpresaDetalleDto>> {
    const resultado = await this.plataforma.listar(consulta);
    return { ...resultado, elementos: resultado.elementos.map(vistaEmpresa) };
  }

  @Get(':id')
  @ApiOkResponse({ type: EmpresaDetalleDto })
  async detalle(@IdEmpresa() id: string): Promise<EmpresaDetalleDto> {
    return vistaEmpresa(await this.plataforma.detalle(id));
  }

  @Post()
  @ApiCreatedResponse()
  async registrar(
    @SesionCuenta() sesion: SesionValidada,
    @Body() datos: EmpresaNuevaDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return {
      id: await this.plataforma.registrar(sesion.usuarioId, datos, origenDe(peticion)),
    };
  }

  @Put(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  modificar(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() { version, ...datos }: EmpresaEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.plataforma.modificar(sesion.usuarioId, id, version, datos, origenDe(peticion));
  }

  @Post(':id/estado')
  @HttpCode(204)
  cambiarEstado(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() datos: CambioEstadoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.plataforma.cambiarEstado(
      sesion.usuarioId,
      id,
      datos.estado,
      datos.motivo,
      origenDe(peticion),
    );
  }

  @Get(':id/modulos')
  @ApiOkResponse({ type: [EstadoModuloDto] })
  modulos(@IdEmpresa() id: string): Promise<EstadoModuloDto[]> {
    return this.plataforma.modulos(id);
  }

  @Put(':id/modulos')
  @HttpCode(204)
  cambiarModulos(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() datos: ModulosDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.plataforma.cambiarModulos(sesion.usuarioId, id, datos.modulos, origenDe(peticion));
  }

  @Get(':id/administradores')
  async administradores(@IdEmpresa() id: string) {
    const lista = await this.plataforma.administradores(id);
    return lista.map(({ id: usuarioId, nombres, apellidos, correo, estado, mfaActivo }) => ({
      id: usuarioId,
      nombres,
      apellidos,
      correo,
      estado,
      mfaActivo,
    }));
  }

  @Post(':id/administradores')
  @ApiCreatedResponse()
  async invitarAdministrador(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() datos: AdministradorNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return {
      id: await this.plataforma.invitarAdministrador(
        sesion.usuarioId,
        id,
        datos,
        origenDe(peticion),
      ),
    };
  }

  @Post(':id/administradores/:usuarioId/reenviar-invitacion')
  @HttpCode(204)
  reenviarInvitacion(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @IdAdministrador() usuarioId: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.plataforma.reenviarInvitacion(sesion.usuarioId, id, usuarioId, origenDe(peticion));
  }

  @Post(':id/administradores/:usuarioId/restablecer-mfa')
  @HttpCode(204)
  restablecerMfa(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @IdAdministrador() usuarioId: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.plataforma.restablecerSegundoFactor(
      sesion.usuarioId,
      id,
      usuarioId,
      datos.motivo,
      origenDe(peticion),
    );
  }
}
