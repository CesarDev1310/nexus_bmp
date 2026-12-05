import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { AutenticacionService } from '../application/autenticacion.service';
import { ContrasenaService } from '../application/contrasena.service';
import { MfaService } from '../application/mfa.service';
import type { SesionValidada } from '../application/puertos';
import {
  borrarCookies,
  COOKIE_ACCESO,
  COOKIE_REFRESCO,
  escribirCookies,
  leerCookie,
} from './cookies';
import { Comun, PermiteSinMfa, Publico, SesionCuenta, SinActividad } from './decoradores';
import {
  CambioContrasenaDto,
  CodigoDto,
  CodigosDto,
  ConfiguracionMfaDto,
  CredencialesDto,
  DesafioDto,
  EnlaceDto,
  RecuperarDto,
  SegundoFactorDto,
  SesionDto,
} from './dto';

@ApiTags('auth')
@ApiExtraModels(SesionDto, DesafioDto)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly autenticacion: AutenticacionService,
    private readonly contrasena: ContrasenaService,
    private readonly mfa: MfaService,
  ) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({
    schema: { oneOf: [{ $ref: getSchemaPath(SesionDto) }, { $ref: getSchemaPath(DesafioDto) }] },
  })
  async iniciar(
    @Body() credenciales: CredencialesDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<SesionDto | DesafioDto> {
    const ingreso = await this.autenticacion.iniciarSesion(
      credenciales.correo,
      credenciales.password,
      origenDe(peticion),
    );
    if ('desafio' in ingreso) return { mfaRequerido: true, desafio: ingreso.desafio };
    escribirCookies(respuesta, ingreso.tokens);
    return ingreso.vista;
  }

  @Publico()
  @Post('mfa')
  @HttpCode(200)
  @ApiOkResponse({ type: SesionDto })
  async segundoFactor(
    @Body() datos: SegundoFactorDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<SesionDto> {
    const { tokens, vista } = await this.autenticacion.verificarSegundoFactor(
      datos.desafio,
      datos.codigo,
      origenDe(peticion),
    );
    escribirCookies(respuesta, tokens);
    return vista;
  }

  @Comun()
  @PermiteSinMfa()
  @Post('mfa/configuracion')
  @HttpCode(200)
  @ApiOkResponse({ type: ConfiguracionMfaDto })
  prepararSegundoFactor(@SesionCuenta() sesion: SesionValidada): Promise<ConfiguracionMfaDto> {
    return this.mfa.configurar(sesion);
  }

  @Comun()
  @PermiteSinMfa()
  @Post('mfa/activar')
  @HttpCode(200)
  @ApiOkResponse({ type: CodigosDto })
  async activarSegundoFactor(
    @SesionCuenta() sesion: SesionValidada,
    @Body() datos: CodigoDto,
    @Req() peticion: Peticion,
  ): Promise<CodigosDto> {
    return { codigos: await this.mfa.activar(sesion, datos.codigo, origenDe(peticion)) };
  }

  /** Responde 200 exista o no el correo (HU-052 CA2). */
  @Publico()
  @Post('recuperar')
  @HttpCode(200)
  async recuperar(@Body() datos: RecuperarDto, @Req() peticion: Peticion): Promise<object> {
    await this.contrasena.solicitarRecuperacion(datos.correo, origenDe(peticion));
    return {};
  }

  @Publico()
  @Post('restablecer')
  @HttpCode(204)
  @ApiNoContentResponse()
  restablecer(@Body() datos: EnlaceDto, @Req() peticion: Peticion): Promise<void> {
    return this.contrasena.restablecer(datos.token, datos.password, origenDe(peticion));
  }

  @Publico()
  @Post('activar')
  @HttpCode(204)
  @ApiNoContentResponse()
  activar(@Body() datos: EnlaceDto, @Req() peticion: Peticion): Promise<void> {
    return this.contrasena.activar(datos.token, datos.password, origenDe(peticion));
  }

  @Comun()
  @Post('contrasena')
  @HttpCode(204)
  @ApiNoContentResponse()
  cambiarContrasena(
    @SesionCuenta() sesion: SesionValidada,
    @Body() datos: CambioContrasenaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.contrasena.cambiar(sesion, datos.actual, datos.nueva, origenDe(peticion));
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
  @Comun()
  @PermiteSinMfa()
  @SinActividad()
  @Get('sesion')
  @ApiOkResponse({ type: SesionDto })
  ver(@SesionCuenta() sesion: SesionValidada): Promise<SesionDto> {
    return this.autenticacion.verSesion(sesion);
  }

  /** Acción explícita para continuar la sesión (HU-001 CA10). */
  @Comun()
  @PermiteSinMfa()
  @Post('continuar')
  @HttpCode(200)
  @ApiOkResponse({ type: SesionDto })
  continuar(@SesionCuenta() sesion: SesionValidada): Promise<SesionDto> {
    return this.autenticacion.verSesion(sesion);
  }
}
