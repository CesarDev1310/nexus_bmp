import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { type Prioridad, PRIORIDADES } from '../../tareas';

/** Solo paginación: la versión 1 no ofrece búsqueda. */
export class ConsultaPublicaDto extends OmitType(ConsultaPaginada, ['buscar'] as const) {}

class ReferenciaPublicaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

export class SolicitudPublicaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) codigo!: string | null;
  @ApiProperty() asunto!: string;
  @ApiProperty({ type: ReferenciaPublicaDto }) tipo!: ReferenciaPublicaDto;
  @ApiProperty() estado!: string;
  @ApiProperty({ type: ReferenciaPublicaDto }) solicitante!: ReferenciaPublicaDto;
  @ApiProperty({ type: ReferenciaPublicaDto, nullable: true }) area!: ReferenciaPublicaDto | null;
  @ApiProperty({ type: String, nullable: true }) importe!: string | null;
  @ApiProperty({ type: String, nullable: true }) moneda!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) fechaEnvio!: Date | null;
}

export class TareaPublicaDto {
  @ApiProperty() id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty({ enum: PRIORIDADES }) prioridad!: string;
  @ApiProperty() estado!: string;
  @ApiProperty({ format: 'date' }) fechaLimite!: string;
  @ApiProperty({ type: ReferenciaPublicaDto, nullable: true })
  responsable!: ReferenciaPublicaDto | null;
  @ApiProperty({ type: ReferenciaPublicaDto, nullable: true }) area!: ReferenciaPublicaDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
}

export class TareaPublicaNuevaDto {
  @Texto()
  titulo!: string;

  @ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO })
  @IsOptional()
  @Recortar()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(MAXIMO_COMENTARIO)
  descripcion?: string;

  @ApiProperty({ enum: PRIORIDADES })
  @IsIn(PRIORIDADES, { message: 'Seleccione una prioridad.' })
  prioridad!: Prioridad;

  @Fecha()
  fechaLimite!: string;

  @ApiPropertyOptional({ description: 'Indique un responsable o un área.' })
  @IsOptional()
  @IsUUID(undefined, { message: 'Identificador no válido.' })
  responsableId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID(undefined, { message: 'Identificador no válido.' })
  areaId?: string;
}

export class ExistenciaPublicaDto {
  @ApiProperty() sku!: string;
  @ApiProperty() producto!: string;
  @ApiProperty() unidad!: string;
  @ApiProperty() almacen!: string;
  @ApiProperty() cantidad!: string;
  @ApiProperty({ type: String, nullable: true }) minimo!: string | null;
  @ApiProperty({ type: String, nullable: true }) maximo!: string | null;
}
