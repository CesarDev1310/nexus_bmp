/** HU-007, HU-073 y HU-080. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, Max, MaxLength, Min } from 'class-validator';
import { Fecha, Recortar, Texto } from '../../../shared/dto';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { TIPO_ARCHIVO } from '../../exportaciones';
import { Publico, SesionCuenta, type SesionValidada, SoloPlataforma } from '../../identidad';
import { DatosPersonalesService } from '../application/datos-personales.service';
import { PaquetesService, type VistaPaquete } from '../application/paquetes.service';
import { SuscripcionesService, type VistaSuscripcion } from '../application/suscripciones.service';
import { ESTADOS_SUSCRIPCION } from '../domain/suscripcion';
import { VersionSuscripcionDto } from './version.dto';

class SuscripcionNuevaDto {
  @Texto()
  plan!: string;

  @Fecha()
  inicio!: string;

  @Fecha()
  fin!: string;
}

class RenovacionDto extends VersionSuscripcionDto {
  @Fecha()
  fin!: string;
}

class SuscripcionDto {
  @ApiProperty() id!: string;
  @ApiProperty() plan!: string;
  @ApiProperty({ format: 'date' }) inicio!: string;
  @ApiProperty({ format: 'date' }) fin!: string;
  @ApiProperty({ enum: ESTADOS_SUSCRIPCION }) estado!: string;
  @ApiProperty() version!: number;
}

class AvisoPlataformaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) empresaId!: string | null;
  @ApiProperty() titulo!: string;
  @ApiProperty({ type: String, format: 'date-time' }) creada!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) leidaEn!: Date | null;
}

class PedidoPaqueteDto {
  @ApiProperty({ maxLength: 254 })
  @Recortar()
  @MaxLength(254)
  @IsEmail({}, { message: 'Ingrese un correo válido.' })
  correoRemitente!: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true }, { message: 'Ingrese fecha y hora.' })
  solicitudRecibidaEn!: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true }, { message: 'Ingrese fecha y hora.' })
  llamadaConfirmadaEn!: string;
}

class RetencionDto {
  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  anios!: number;
}

class FormatoDto {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

class SupresionDto {
  @ApiProperty({ description: 'El correo del usuario, escrito de nuevo.' })
  @Recortar()
  @MaxLength(254)
  @IsEmail({}, { message: 'Ingrese un correo válido.' })
  correo!: string;

  @ApiProperty()
  @IsBoolean()
  irreversible!: boolean;
}

const IdEmpresa = () => IdRuta('empresa');
const IdSuscripcion = () => IdRuta('suscripcion', 'suscripcionId');

@ApiTags('plataforma')
@SoloPlataforma()
@Controller('plataforma')
export class PlataformaDatosController {
  constructor(
    private readonly suscripciones: SuscripcionesService,
    private readonly paquetes: PaquetesService,
  ) {}

  @Get('empresas/:id/suscripciones')
  @ApiOkResponse({ type: [SuscripcionDto] })
  listar(@IdEmpresa() id: string): Promise<VistaSuscripcion[]> {
    return this.suscripciones.listar(id);
  }

  @Post('empresas/:id/suscripciones')
  @ApiCreatedResponse()
  async registrar(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() datos: SuscripcionNuevaDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return {
      id: await this.suscripciones.registrar(sesion.usuarioId, id, datos, origenDe(peticion)),
    };
  }

  @Post('empresas/:id/suscripciones/:suscripcionId/renovar')
  @HttpCode(204)
  @ApiNoContentResponse()
  renovar(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @IdSuscripcion() suscripcionId: string,
    @Body() { version, fin }: RenovacionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.suscripciones.renovar(
      sesion.usuarioId,
      id,
      suscripcionId,
      version,
      fin,
      origenDe(peticion),
    );
  }

  @Post('empresas/:id/suscripciones/:suscripcionId/:accion')
  @HttpCode(204)
  @ApiNoContentResponse()
  cambiar(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @IdSuscripcion() suscripcionId: string,
    @Param('accion') accion: string,
    @Body() { version }: VersionSuscripcionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    if (accion !== 'suspender' && accion !== 'cancelar') {
      throw new RecursoNoEncontrado('suscripcion', suscripcionId);
    }
    return this.suscripciones.cambiarSituacion(
      sesion.usuarioId,
      id,
      suscripcionId,
      version,
      accion,
      origenDe(peticion),
    );
  }

  @Get('avisos')
  @ApiOkResponse({ type: [AvisoPlataformaDto] })
  avisos(@SesionCuenta() sesion: SesionValidada): Promise<AvisoPlataformaDto[]> {
    return this.suscripciones.avisos(sesion.usuarioId);
  }

  @Post('avisos/leidos')
  @HttpCode(204)
  @ApiNoContentResponse()
  leidos(@SesionCuenta() sesion: SesionValidada): Promise<void> {
    return this.suscripciones.marcarLeidos(sesion.usuarioId);
  }

  /** CA1: solo el estado; no hay forma de abrir ni descargar el paquete desde aquí. */
  @Get('empresas/:id/paquetes')
  @ApiOkResponse()
  verPaquetes(@IdEmpresa() id: string): Promise<VistaPaquete[]> {
    return this.paquetes.listar(id);
  }

  @Post('empresas/:id/paquetes')
  @ApiCreatedResponse()
  async pedirPaquete(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @Body() datos: PedidoPaqueteDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return {
      id: await this.paquetes.solicitar(sesion.usuarioId, id, datos, origenDe(peticion)),
    };
  }

  @Get('retencion')
  @ApiOkResponse({ type: RetencionDto })
  async retencion(): Promise<RetencionDto> {
    return { anios: await this.paquetes.retencion() };
  }

  @Put('retencion')
  @HttpCode(204)
  @ApiNoContentResponse()
  fijarRetencion(
    @SesionCuenta() sesion: SesionValidada,
    @Body() { anios }: RetencionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.paquetes.fijarRetencion(sesion.usuarioId, anios, origenDe(peticion));
  }

  @Post('retencion/ejecutar')
  @HttpCode(200)
  @ApiOkResponse()
  async depurar(
    @SesionCuenta() sesion: SesionValidada,
    @Req() peticion: Peticion,
  ): Promise<{ empresas: number }> {
    return { empresas: await this.paquetes.depurar(sesion.usuarioId, origenDe(peticion)) };
  }
}

/** El enlace de 72 h que recibe el contacto: sin sesión, porque la empresa puede no tenerla. */
@ApiTags('paquetes')
@Controller('paquetes')
export class PaquetesController {
  constructor(private readonly paquetes: PaquetesService) {}

  @Publico()
  @Get(':token')
  @ApiProduces('application/zip')
  async descargar(
    @Param('token') token: string,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.paquetes.descargar(token, origenDe(peticion)), {
      type: 'application/zip',
      disposition: 'attachment; filename="datos-empresa.zip"',
    });
  }
}

@ApiTags('usuarios')
@Controller('usuarios/:id/datos-personales')
export class DatosPersonalesController {
  constructor(private readonly datos: DatosPersonalesService) {}

  @Post('exportar')
  @HttpCode(200)
  @Requiere('configuracion', 'eliminar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() { formato }: FormatoDto,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    const archivo = await this.datos.exportar(acceso, id, formato, origenDe(peticion));
    return new StreamableFile(archivo, {
      type: TIPO_ARCHIVO[formato],
      disposition: `attachment; filename="datos-personales.${formato}"`,
    });
  }

  @Post('suprimir')
  @HttpCode(204)
  @Requiere('configuracion', 'eliminar')
  @ApiNoContentResponse()
  suprimir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Body() datos: SupresionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.datos.suprimir(acceso, id, datos, origenDe(peticion));
  }
}
