import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import { Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import {
  ENTIDADES_REGLA,
  type EntidadRegla,
  ESTADOS_EJECUCION,
  type EstadoEjecucion,
  type EventoRegla,
  EVENTOS_REGLA,
  MAXIMO_CONDICIONES,
} from '../domain/regla';

/** Las condiciones y la acción las revisa el dominio, según la entidad. */
export class ReglaDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ enum: ENTIDADES_REGLA })
  @IsIn(ENTIDADES_REGLA, { message: 'Seleccione sobre qué actúa.' })
  entidad!: EntidadRegla;

  @ApiProperty({ enum: EVENTOS_REGLA })
  @IsIn(EVENTOS_REGLA, { message: 'Seleccione cuándo se dispara.' })
  evento!: EventoRegla;

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  @IsArray()
  @ArrayMaxSize(MAXIMO_CONDICIONES, {
    message: `Use como máximo ${MAXIMO_CONDICIONES} condiciones.`,
  })
  condiciones!: unknown[];

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject({ message: 'Configure la acción.' })
  accion!: object;

  @ApiProperty()
  @IsBoolean()
  activa!: boolean;
}

export class ReglaEdicionDto extends ReglaDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class CriteriosEjecucionDto extends ConsultaPaginada {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  reglaId?: string;

  @ApiPropertyOptional({ enum: ESTADOS_EJECUCION })
  @IsOptional()
  @IsIn(ESTADOS_EJECUCION)
  estado?: EstadoEjecucion;
}

export class ReglaVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ enum: ENTIDADES_REGLA }) entidad!: string;
  @ApiProperty({ enum: EVENTOS_REGLA }) evento!: string;
  @ApiProperty({ type: 'array', items: { type: 'object' } }) condiciones!: unknown[];
  @ApiProperty({ type: 'object', additionalProperties: true }) accion!: object;
  @ApiProperty() activa!: boolean;
  @ApiProperty() autorId!: string;
  @ApiProperty() version!: number;
}

export class EjecucionDto {
  @ApiProperty() id!: string;
  @ApiProperty() reglaId!: string;
  @ApiProperty() regla!: string;
  @ApiProperty() eventoId!: string;
  @ApiProperty({ enum: ENTIDADES_REGLA }) entidad!: string;
  @ApiProperty() entidadId!: string;
  @ApiProperty() nivel!: number;
  @ApiProperty({ enum: ESTADOS_EJECUCION }) estado!: string;
  @ApiProperty() intentos!: number;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) creada!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) terminada!: Date | null;
}
