import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import {
  ENTIDADES_DE_TAREA,
  type EntidadDeTarea,
  VISTAS_TAREA,
} from '../application/repositorio-tareas';
import { ESTADOS_TAREA, type EstadoTarea, PRIORIDADES, type Prioridad } from '../domain/tarea';

const VERSION = { message: 'Indique la versión del registro.' };

export class TareaDto {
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

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione una persona.' })
  responsableId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione un área.' })
  areaId?: string | null;
}

export class TareaNuevaDto extends TareaDto {
  @ApiPropertyOptional({ enum: ENTIDADES_DE_TAREA })
  @IsOptional()
  @IsIn(ENTIDADES_DE_TAREA)
  entidadTipo?: EntidadDeTarea;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID(undefined, { message: 'El registro asociado no existe.' })
  entidadId?: string;
}

export class TareaEdicionDto extends TareaDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class VersionTareaDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class ComentarioTareaDto {
  @Texto(MAXIMO_COMENTARIO)
  texto!: string;
}

export class CriteriosTareaDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: VISTAS_TAREA })
  @IsOptional()
  @IsIn(VISTAS_TAREA)
  vista?: (typeof VISTAS_TAREA)[number];

  @ApiPropertyOptional({ enum: ESTADOS_TAREA })
  @IsOptional()
  @IsIn(ESTADOS_TAREA)
  estado?: EstadoTarea;

  @ApiPropertyOptional({ enum: PRIORIDADES })
  @IsOptional()
  @IsIn(PRIORIDADES)
  prioridad?: Prioridad;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;
}

export class ExportacionTareasDto extends OmitType(CriteriosTareaDto, ['pagina', 'tamano']) {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

class ReferenciaTareaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class EntidadTareaDto {
  @ApiProperty({ enum: ENTIDADES_DE_TAREA }) tipo!: string;
  @ApiProperty() id!: string;
}

class AccionesTareaDto {
  @ApiProperty() editar!: boolean;
  @ApiProperty() tomar!: boolean;
  @ApiProperty() iniciar!: boolean;
  @ApiProperty() completar!: boolean;
  @ApiProperty() cancelar!: boolean;
  @ApiProperty() reabrir!: boolean;
  @ApiProperty() comentar!: boolean;
}

export class TareaVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty({ enum: PRIORIDADES }) prioridad!: string;
  @ApiProperty({ format: 'date' }) fechaLimite!: string;
  @ApiProperty({ enum: ESTADOS_TAREA }) estado!: string;
  @ApiProperty({ type: ReferenciaTareaDto, nullable: true })
  responsable!: ReferenciaTareaDto | null;
  @ApiProperty({ type: ReferenciaTareaDto, nullable: true }) area!: ReferenciaTareaDto | null;
  @ApiProperty({ type: ReferenciaTareaDto }) creadaPor!: ReferenciaTareaDto;
  @ApiProperty({ type: EntidadTareaDto, nullable: true }) entidad!: EntidadTareaDto | null;
  @ApiProperty() vencida!: boolean;
  @ApiProperty() cumplimiento!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completadaEn!: Date | null;
  @ApiProperty({ format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty() version!: number;
  @ApiProperty({ type: AccionesTareaDto }) acciones!: AccionesTareaDto;
}

class ComentarioVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: ReferenciaTareaDto }) autor!: ReferenciaTareaDto;
  @ApiProperty() texto!: string;
  @ApiProperty({ format: 'date-time' }) fecha!: Date;
}

export class TareaDetalleDto extends TareaVistaDto {
  @ApiProperty({ type: [ComentarioVistaDto] }) comentarios!: ComentarioVistaDto[];
}

export class OpcionesTareaDto {
  @ApiProperty({ type: [ReferenciaTareaDto] }) responsables!: ReferenciaTareaDto[];
  @ApiProperty({ type: [ReferenciaTareaDto] }) areas!: ReferenciaTareaDto[];
}
