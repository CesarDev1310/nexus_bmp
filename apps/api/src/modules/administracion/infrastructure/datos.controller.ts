/** HU-007, HU-073 y HU-080. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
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
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsUUID,
  Max,
  MaxLength,
  Min,
  IsNumber,
  IsOptional,
  ValidateIf,
} from 'class-validator';
import { Fecha, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { TIPO_ARCHIVO } from '../../exportaciones';
import { MODULOS, type Modulo } from '../../empresas';
import { Publico, SesionCuenta, type SesionValidada, SoloPlataforma } from '../../identidad';
import { DatosPersonalesService } from '../application/datos-personales.service';
import { PaquetesService, type VistaPaquete } from '../application/paquetes.service';
import { type ConsumoEmpresa, type MiPlan, PlanesService } from '../application/planes.service';
import type { Movimiento, Plan } from '../application/repositorio-plataforma';
import { SuscripcionesService, type VistaSuscripcion } from '../application/suscripciones.service';
import { ESTADOS_SUSCRIPCION } from '../domain/suscripcion';
import { VersionSuscripcionDto } from './version.dto';

class SuscripcionNuevaDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Elija un plan.' })
  planId!: string;

  @Fecha()
  inicio!: string;

  @Fecha()
  fin!: string;
}

class RenovacionDto extends VersionSuscripcionDto {
  @Fecha()
  fin!: string;
}

class CambioPlanDto extends VersionSuscripcionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Elija un plan.' })
  planId!: string;
}

class PlanNuevoDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ type: Number, nullable: true, minimum: 1 })
  @ValidateIf((_, v) => v !== null)
  @IsInt({ message: 'Ingrese un número entero o deje sin límite.' })
  @Min(1)
  @Max(1_000_000)
  maxUsuarios!: number | null;

  @ApiProperty({ type: Number, nullable: true, minimum: 1 })
  @ValidateIf((_, v) => v !== null)
  @IsInt({ message: 'Ingrese un número entero o deje sin límite.' })
  @Min(1)
  @Max(100_000_000)
  maxAlmacenamientoMb!: number | null;

  @ApiProperty({ enum: MODULOS, isArray: true })
  @IsArray()
  @ArrayMaxSize(MODULOS.length)
  @IsIn(MODULOS, { each: true, message: 'Módulo desconocido.' })
  modulos!: Modulo[];

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;

  @ApiProperty({ type: Number, nullable: true, minimum: 0, required: false })
  @ValidateIf((_, v) => v != null)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Ingrese un precio con hasta dos decimales.' })
  @Min(0)
  @Max(10_000_000)
  precio?: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'PEN', required: false })
  @ValidateIf((_, v) => v != null)
  @IsIn(['PEN', 'USD'], { message: 'Moneda no admitida.' })
  moneda?: string | null;

  @ApiProperty({ minimum: 1, maximum: 36, required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36)
  meses?: number;
}

class PlanEdicionDto extends PlanNuevoDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

class PlanDto extends PlanEdicionDto {
  @ApiProperty() id!: string;
}

class AvisosCambioDto {
  @ApiProperty({ type: [String] }) avisos!: string[];
}

class MovimientoDto {
  @ApiProperty() suscripcionId!: string;
  @ApiProperty() accion!: string;
  @ApiProperty() plan!: string;
  @ApiProperty({ format: 'date' }) inicio!: string;
  @ApiProperty({ format: 'date' }) fin!: string;
  @ApiProperty() usuarioId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
}

class ConsumoEmpresaDto {
  @ApiProperty() empresaId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() estado!: string;
  @ApiProperty({ type: String, nullable: true }) plan!: string | null;
  @ApiProperty({ type: Number, nullable: true }) maxUsuarios!: number | null;
  @ApiProperty({ type: Number, nullable: true }) maxAlmacenamientoMb!: number | null;
  @ApiProperty() usuariosActivos!: number;
  @ApiProperty() usuariosInvitados!: number;
  @ApiProperty() almacenamientoBytes!: number;
  @ApiProperty({ type: [String] }) modulos!: Modulo[];
  @ApiProperty({ type: String, format: 'date-time' }) corte!: Date;
}

class SuscripcionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) planId!: string | null;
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
    private readonly planes: PlanesService,
  ) {}

  @Get('planes')
  @ApiOkResponse({ type: [PlanDto] })
  catalogo(): Promise<Plan[]> {
    return this.planes.listar();
  }

  @Post('planes')
  @ApiCreatedResponse()
  async crearPlan(
    @SesionCuenta() sesion: SesionValidada,
    @Body() datos: PlanNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.planes.crear(sesion.usuarioId, datos, origenDe(peticion)) };
  }

  @Put('planes/:id')
  @HttpCode(204)
  @ApiNoContentResponse()
  editarPlan(
    @SesionCuenta() sesion: SesionValidada,
    @IdRuta('plan') id: string,
    @Body() { version, ...datos }: PlanEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.planes.editar(sesion.usuarioId, id, version, datos, origenDe(peticion));
  }

  @Get('consumo')
  @RespuestaPaginada(ConsumoEmpresaDto)
  consumo(@Query() consulta: ConsultaPaginada): Promise<Pagina<ConsumoEmpresa>> {
    return this.planes.consumos(consulta);
  }

  @Get('empresas/:id/suscripciones/historial')
  @ApiOkResponse({ type: [MovimientoDto] })
  historial(@IdEmpresa() id: string): Promise<Movimiento[]> {
    return this.suscripciones.historial(id);
  }

  @Post('empresas/:id/suscripciones/:suscripcionId/plan')
  @HttpCode(200)
  @ApiOkResponse({ type: AvisosCambioDto })
  async cambiarPlan(
    @SesionCuenta() sesion: SesionValidada,
    @IdEmpresa() id: string,
    @IdSuscripcion() suscripcionId: string,
    @Body() { version, planId }: CambioPlanDto,
    @Req() peticion: Peticion,
  ): Promise<AvisosCambioDto> {
    return {
      avisos: await this.suscripciones.cambiarPlan(
        sesion.usuarioId,
        id,
        suscripcionId,
        version,
        planId,
        origenDe(peticion),
      ),
    };
  }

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

/** HU-051: la empresa consulta su plan y su consumo. */
@ApiTags('empresa')
@Controller('empresa/plan')
export class MiPlanController {
  constructor(private readonly planes: PlanesService) {}

  @Get()
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse()
  consultar(@Acceso() acceso: ContextoAcceso): Promise<MiPlan> {
    return this.planes.miPlan(acceso.empresaId);
  }
}
