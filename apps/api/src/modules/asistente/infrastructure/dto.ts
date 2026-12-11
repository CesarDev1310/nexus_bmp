import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { MAXIMO_PREGUNTA } from '../domain/consulta';

const TIPOS = ['consulta', 'resumen'] as const;
const RESULTADOS = ['respondida', 'sin_informacion', 'rechazada', 'error'] as const;
const ESTADOS_ANOMALIA = ['pendiente', 'confirmada', 'descartada'] as const;
const TIPOS_RESUMEN = ['solicitud', 'documento', 'orden', 'gasto', 'tarea', 'producto', 'reporte'];

export class ConfiguracionIADto {
  @ApiProperty() @IsBoolean() habilitado!: boolean;
}

export class ConsultaDto {
  @Texto(MAXIMO_PREGUNTA)
  pregunta!: string;
}

export class ResumenDto {
  @ApiProperty({ enum: TIPOS_RESUMEN }) @IsIn(TIPOS_RESUMEN) tipo!: string;

  @ApiProperty({
    description: 'Identificador del registro; para un reporte, el módulo (por ejemplo, gastos).',
  })
  @Recortar()
  @IsString()
  @MaxLength(60)
  id!: string;
}

export class FuenteDto {
  @ApiProperty() n!: number;
  @ApiProperty() tipo!: string;
  @ApiProperty() id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty() enlace!: string;
}

export class RespuestaDto {
  @ApiProperty() id!: string;
  @ApiProperty() respuesta!: string;
  @ApiProperty({ enum: ['respondida', 'sin_informacion'] }) resultado!: string;
  @ApiProperty({ type: [FuenteDto] }) fuentes!: FuenteDto[];
}

export class EstadoIADto {
  @ApiProperty() habilitado!: boolean;
  @ApiProperty() disponible!: boolean;
  @ApiProperty() proveedor!: string;
  @ApiProperty() modelo!: string;
  @ApiProperty() demostracion!: boolean;
  @ApiProperty() consultasPorHora!: number;
  @ApiProperty() consultasRestantes!: number;
}

export class CriteriosInteraccionDto extends ConsultaPaginada {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  @ApiPropertyOptional({ enum: TIPOS }) @IsOptional() @IsIn(TIPOS) tipo?: (typeof TIPOS)[number];

  @ApiPropertyOptional({ enum: RESULTADOS })
  @IsOptional()
  @IsIn(RESULTADOS)
  resultado?: (typeof RESULTADOS)[number];

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  desde?: Date;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  hasta?: Date;
}

export class FuenteRegistradaDto extends FuenteDto {
  @ApiProperty() citada!: boolean;
}

export class InteraccionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'object', additionalProperties: true }) usuario!: object;
  @ApiProperty() fecha!: Date;
  @ApiProperty({ enum: TIPOS }) tipo!: string;
  @ApiProperty() consulta!: string;
  @ApiProperty() respuesta!: string;
  @ApiProperty({ type: [FuenteRegistradaDto] }) fuentes!: FuenteRegistradaDto[];
  @ApiProperty({ enum: RESULTADOS }) resultado!: string;
  @ApiProperty() proveedor!: string;
  @ApiProperty() modelo!: string;
  @ApiProperty() tokensEntrada!: number;
  @ApiProperty() tokensSalida!: number;
}

export class CriteriosAnomaliaDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: ESTADOS_ANOMALIA })
  @IsOptional()
  @IsIn(ESTADOS_ANOMALIA)
  estado?: (typeof ESTADOS_ANOMALIA)[number];
}

export class RevisionAnomaliaDto {
  @ApiProperty({ enum: ['confirmada', 'descartada'] })
  @IsIn(['confirmada', 'descartada'])
  estado!: 'confirmada' | 'descartada';

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(500)
  nota?: string;

  @ApiProperty() @IsInt() @Min(1) version!: number;
}

export class AnomaliaDto {
  @ApiProperty() id!: string;
  @ApiProperty() regla!: string;
  @ApiProperty() modulo!: string;
  @ApiProperty() entidadTipo!: string;
  @ApiProperty() entidadId!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ description: 'Por qué se señaló, en palabras.' }) criterio!: string;
  @ApiProperty() valor!: number;
  @ApiProperty() referencia!: number;
  @ApiProperty({ nullable: true }) moneda!: string | null;
  @ApiProperty() enlace!: string;
  @ApiProperty() detectada!: Date;
  @ApiProperty({ enum: ESTADOS_ANOMALIA }) estado!: string;
  @ApiProperty({ nullable: true }) revisadaPor!: string | null;
  @ApiProperty({ nullable: true }) revisadaEn!: Date | null;
  @ApiProperty({ nullable: true }) nota!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty() puedeRevisar!: boolean;
}
