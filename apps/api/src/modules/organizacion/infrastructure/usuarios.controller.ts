import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, ConAcceso, type ContextoAcceso, Requiere } from '../../accesos';
import { UsuariosService } from '../application/usuarios.service';
import {
  AlertaOrganizacionDto,
  ConsultaUsuariosDto,
  InhabilitacionDto,
  InvitacionDto,
  MotivoAccionDto,
  PerfilEdicionDto,
  PersonaEdicionDto,
  RolesUsuarioDto,
  UsuarioEmpresaDto,
} from './dto';

@ApiTags('usuarios')
@Controller()
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get('usuarios')
  @Requiere('configuracion', 'consultar')
  @RespuestaPaginada(UsuarioEmpresaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: ConsultaUsuariosDto,
  ): Promise<Pagina<UsuarioEmpresaDto>> {
    return this.usuarios.listar(acceso, consulta, consulta.estado);
  }

  @Get('usuarios/:id')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: UsuarioEmpresaDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
  ): Promise<UsuarioEmpresaDto> {
    return this.usuarios.detalle(acceso, id);
  }

  @Post('usuarios')
  @Requiere('configuracion', 'crear')
  @ApiCreatedResponse()
  async invitar(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: InvitacionDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.usuarios.invitar(acceso, datos, origenDe(peticion)) };
  }

  @Put('usuarios/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() { version, ...datos }: PersonaEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Put('usuarios/:id/roles')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  cambiarRoles(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() datos: RolesUsuarioDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.cambiarRoles(acceso, id, datos.rolIds, origenDe(peticion));
  }

  @Post('usuarios/:id/reenviar-invitacion')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  reenviar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.reenviarInvitacion(acceso, id, origenDe(peticion));
  }

  @Post('usuarios/:id/anular-invitacion')
  @HttpCode(204)
  @Requiere('configuracion', 'eliminar')
  anular(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.anularInvitacion(acceso, id, origenDe(peticion));
  }

  /** Lo que habría que reemplazar antes de una baja o un bloqueo. */
  @Get('usuarios/:id/pendientes')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: [String] })
  pendientes(@Acceso() acceso: ContextoAcceso, @IdRuta('usuario') id: string): Promise<string[]> {
    return this.usuarios.pendientes(acceso, id);
  }

  @Post('usuarios/:id/desactivar')
  @HttpCode(204)
  @Requiere('configuracion', 'eliminar')
  desactivar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() datos: InhabilitacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.desactivar(acceso, id, datos, origenDe(peticion));
  }

  @Post('usuarios/:id/reactivar')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  reactivar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.reactivar(acceso, id, origenDe(peticion));
  }

  @Post('usuarios/:id/bloquear')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  bloquear(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() datos: InhabilitacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.bloquear(acceso, id, datos, origenDe(peticion));
  }

  @Post('usuarios/:id/desbloquear')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  desbloquear(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.desbloquear(acceso, id, origenDe(peticion));
  }

  @Post('usuarios/:id/revocar-sesiones')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  revocar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.revocarSesiones(acceso, id, origenDe(peticion));
  }

  @Post('usuarios/:id/restablecer-mfa')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  restablecerMfa(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() datos: MotivoAccionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.usuarios.restablecerSegundoFactor(acceso, id, datos.motivo, origenDe(peticion));
  }

  @Get('alertas-organizacion')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: [AlertaOrganizacionDto] })
  alertas(@Acceso() acceso: ContextoAcceso): Promise<AlertaOrganizacionDto[]> {
    return this.usuarios.alertas(acceso);
  }

  @Post('alertas-organizacion/:id/resolver')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  resolver(@Acceso() acceso: ContextoAcceso, @IdRuta('alerta') id: string): Promise<void> {
    return this.usuarios.resolverAlerta(acceso, id);
  }

  /** Todo usuario consulta y edita su propio perfil (sección 3). */
  @Get('perfil')
  @ConAcceso()
  @ApiOkResponse({ type: UsuarioEmpresaDto })
  perfil(@Acceso() acceso: ContextoAcceso): Promise<UsuarioEmpresaDto> {
    return this.usuarios.detalle(acceso, acceso.usuarioId);
  }

  @Put('perfil')
  @HttpCode(204)
  @ConAcceso()
  @ApiNoContentResponse()
  async editarPerfil(
    @Acceso() acceso: ContextoAcceso,
    @Body() { version, nombres, apellidos }: PerfilEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    // Área y cargo los define la administración: se conservan.
    const { areaId, cargoId } = await this.usuarios.detalle(acceso, acceso.usuarioId);
    await this.usuarios.editar(
      acceso,
      acceso.usuarioId,
      version,
      { nombres, apellidos, areaId, cargoId },
      origenDe(peticion),
    );
  }
}
