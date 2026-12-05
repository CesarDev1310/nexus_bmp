import { Body, Controller, Get, HttpCode, Put, Query, Req } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TenantDb } from '../../../shared/base-de-datos';
import {
  ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
  RespuestaPaginada,
} from '../../../shared/paginacion';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { CorreoService, ESTADOS_ENVIO, type EstadoEnvio } from '../../correo';
import {
  type ConfiguracionRecordatorio,
  RecordatoriosService,
} from '../application/recordatorios.service';
import {
  type EventoRecordable,
  EVENTOS_RECORDABLES,
  MAXIMO_HORAS,
  MAXIMO_RECORDATORIOS,
} from '../domain/recordatorios';

class ReglaRecordatorioDto {
  @ApiProperty({ enum: EVENTOS_RECORDABLES })
  @IsIn(EVENTOS_RECORDABLES, { message: 'Ese aviso no admite recordatorios.' })
  evento!: EventoRecordable;

  @ApiProperty()
  @IsInt({ message: 'Ingrese un número de horas.' })
  @Min(1)
  @Max(MAXIMO_HORAS, { message: `Use como máximo ${MAXIMO_HORAS} horas.` })
  cadaHoras!: number;

  @ApiProperty()
  @IsInt({ message: 'Ingrese cuántas veces.' })
  @Min(1)
  @Max(MAXIMO_RECORDATORIOS, { message: `Use como máximo ${MAXIMO_RECORDATORIOS}.` })
  maximo!: number;
}

class RecordatoriosDto {
  @ApiProperty({ type: [ReglaRecordatorioDto] })
  @IsArray()
  @ArrayMaxSize(EVENTOS_RECORDABLES.length)
  @ValidateNested({ each: true })
  @Type(() => ReglaRecordatorioDto)
  reglas!: ReglaRecordatorioDto[];
}

class ConfiguracionRecordatorioDto {
  @ApiProperty({ enum: EVENTOS_RECORDABLES }) evento!: string;
  @ApiProperty({ type: Number, nullable: true }) cadaHoras!: number | null;
  @ApiProperty({ type: Number, nullable: true }) maximo!: number | null;
}

class CriteriosEnvioDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: ESTADOS_ENVIO })
  @IsOptional()
  @IsIn(ESTADOS_ENVIO)
  estado?: EstadoEnvio;
}

class EnvioDto {
  @ApiProperty() id!: string;
  @ApiProperty() destinatario!: string;
  @ApiProperty() asunto!: string;
  @ApiProperty({ enum: ESTADOS_ENVIO }) estado!: string;
  @ApiProperty() intentos!: number;
  @ApiProperty({ type: String, nullable: true }) causa!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) creado!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) enviado!: Date | null;
}

/** HU-065: lo configura y lo revisa quien administra la empresa. */
@ApiTags('notificaciones')
@Controller('notificaciones')
export class EnviosController {
  constructor(
    private readonly db: TenantDb,
    private readonly recordatorios: RecordatoriosService,
    private readonly correo: CorreoService,
  ) {}

  @Get('recordatorios')
  @Requiere('configuracion', 'editar')
  @ApiOkResponse({ type: [ConfiguracionRecordatorioDto] })
  configuracion(@Acceso() { empresaId }: ContextoAcceso): Promise<ConfiguracionRecordatorio[]> {
    return this.recordatorios.configuracion(empresaId);
  }

  @Put('recordatorios')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  configurar(
    @Acceso() { empresaId, usuarioId }: ContextoAcceso,
    @Body() { reglas }: RecordatoriosDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.recordatorios.configurar(empresaId, usuarioId, reglas, origenDe(peticion));
  }

  @Get('envios')
  @Requiere('configuracion', 'editar')
  @RespuestaPaginada(EnvioDto)
  async envios(
    @Acceso() { empresaId }: ContextoAcceso,
    @Query() { estado, ...consulta }: CriteriosEnvioDto,
  ): Promise<Pagina<EnvioDto>> {
    const { elementos, total } = await this.db.enEmpresa(empresaId, (trx) =>
      this.correo.envios(trx, empresaId, estado, consulta.tamano, desplazamiento(consulta)),
    );
    return pagina(elementos, total, consulta);
  }
}
