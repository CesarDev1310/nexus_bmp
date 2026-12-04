import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { AutenticacionService } from '../application/autenticacion.service';
import type { SesionValidada } from '../application/puertos';
import {
  borrarCookies,
  COOKIE_ACCESO,
  COOKIE_REFRESCO,
  escribirCookies,
  leerCookie,
} from './cookies';
import { Publico, Sesion, SinActividad } from './decoradores';
import { CredencialesDto, SesionDto } from './dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly autenticacion: AutenticacionService) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: SesionDto })
  async iniciar(
    @Body() credenciales: CredencialesDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<SesionDto> {
    const { tokens, vista } = await this.autenticacion.iniciarSesion(
      credenciales.correo,
      credenciales.password,
      origenDe(peticion),
    );
    escribirCookies(respuesta, tokens);
    return vista;
  }

  @Publico()
  @Post('refresh')
  @HttpCode(204)
  @ApiNoContentResponse()
  async renovar(
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    const tokens = await this.autenticacion.renovar(
      leerCookie(peticion, COOKIE_REFRESCO),
      origenDe(peticion),
    );
    escribirCookies(respuesta, tokens);
  }

  @Publico()
  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse()
  async cerrar(
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    await this.autenticacion.cerrarSesion(
      leerCookie(peticion, COOKIE_ACCESO),
      leerCookie(peticion, COOKIE_REFRESCO),
      origenDe(peticion),
    );
    borrarCookies(respuesta);
  }

  /** Estado de la sesión. No cuenta como actividad: la usa el aviso de expiración. */
  @SinActividad()
  @Get('sesion')
  @ApiOkResponse({ type: SesionDto })
  ver(@Sesion() sesion: SesionValidada): Promise<SesionDto> {
    return this.autenticacion.verSesion(sesion);
  }

  /** Acción explícita para continuar la sesión (HU-001 CA10). */
  @Post('continuar')
  @HttpCode(200)
  @ApiOkResponse({ type: SesionDto })
  continuar(@Sesion() sesion: SesionValidada): Promise<SesionDto> {
    return this.autenticacion.verSesion(sesion);
  }
}
