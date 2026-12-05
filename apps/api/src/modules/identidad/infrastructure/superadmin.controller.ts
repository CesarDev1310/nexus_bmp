import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { origenDe, type Peticion } from '../../../shared/peticion';
import type { SesionValidada } from '../application/puertos';
import { SuperadminService } from '../application/superadmin.service';
import type { EstadoCuenta } from '../domain/politica';
import { SesionCuenta, SoloPlataforma } from './decoradores';
import { MotivoDto, SuperadminDto, SuperadministradorDto } from './dto';

const Id = () =>
  Param(
    'id',
    new ParseUUIDPipe({
      exceptionFactory: () => new RecursoNoEncontrado('superadministrador'),
    }),
  );

@ApiTags('plataforma')
@SoloPlataforma()
@Controller('plataforma/superadministradores')
export class SuperadminController {
  constructor(private readonly superadmin: SuperadminService) {}

  @Get()
  @ApiOkResponse({ type: [SuperadministradorDto] })
  listar(): Promise<SuperadministradorDto[]> {
    return this.superadmin.listar();
  }

  /** El primer Superadministrador crea el segundo desde aquí (HU-086 CA4). */
  @Post()
  @ApiCreatedResponse()
  async invitar(
    @SesionCuenta() sesion: SesionValidada,
    @Body() datos: SuperadminDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.superadmin.invitar(sesion.usuarioId, datos, origenDe(peticion)) };
  }

  @Post(':id/reenviar-invitacion')
  @HttpCode(204)
  @ApiNoContentResponse()
  reenviar(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.superadmin.reenviarInvitacion(sesion.usuarioId, id, origenDe(peticion));
  }

  @Post(':id/desactivar')
  @HttpCode(204)
  desactivar(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(sesion, id, 'Inactivo', datos, peticion);
  }

  @Post(':id/bloquear')
  @HttpCode(204)
  bloquear(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(sesion, id, 'Bloqueado', datos, peticion);
  }

  @Post(':id/activar')
  @HttpCode(204)
  activar(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.cambiar(sesion, id, 'Activo', datos, peticion);
  }

  @Post(':id/restablecer-contrasena')
  @HttpCode(204)
  restablecerContrasena(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.superadmin.restablecerContrasena(
      sesion.usuarioId,
      id,
      datos.motivo,
      origenDe(peticion),
    );
  }

  @Post(':id/restablecer-mfa')
  @HttpCode(204)
  restablecerMfa(
    @SesionCuenta() sesion: SesionValidada,
    @Id() id: string,
    @Body() datos: MotivoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.superadmin.restablecerSegundoFactor(
      sesion.usuarioId,
      id,
      datos.motivo,
      origenDe(peticion),
    );
  }

  private cambiar(
    sesion: SesionValidada,
    id: string,
    estado: EstadoCuenta,
    datos: MotivoDto,
    peticion: Peticion,
  ): Promise<void> {
    return this.superadmin.cambiarEstado(
      sesion.usuarioId,
      id,
      estado,
      datos.motivo,
      origenDe(peticion),
    );
  }
}
