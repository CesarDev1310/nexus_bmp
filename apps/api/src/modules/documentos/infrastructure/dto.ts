import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Fecha, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import {
  ANTICIPACION_POR_DEFECTO,
  ENTIDADES_DOCUMENTO,
  type EntidadTipo,
  MAXIMO_ANTICIPACION,
  MAXIMO_CATEGORIA,
  MAXIMO_ETIQUETA,
  MAXIMO_ETIQUETAS,
  MAXIMO_RESPONSABLES,
} from '../domain/documento';

/** En un formulario con archivo todo llega como texto: las etiquetas, separadas por comas. */
const lista = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean)
    : value;

const booleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class DocumentoDatosDto {
  @Texto()
  nombre!: string;

  @Texto(MAXIMO_CATEGORIA)
  categoria!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @ArrayMaxSize(MAXIMO_ETIQUETAS, { message: `Use como máximo ${MAXIMO_ETIQUETAS} etiquetas.` })
  @IsString({ each: true })
  @MaxLength(MAXIMO_ETIQUETA, {
    each: true,
    message: `Cada etiqueta admite ${MAXIMO_ETIQUETA} caracteres.`,
  })
  etiquetas: string[] = [];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(booleano)
  @IsBoolean()
  sensible: boolean = false;
}

export class DocumentoNuevoDto extends DocumentoDatosDto {
  @ApiProperty({ enum: ENTIDADES_DOCUMENTO })
  @IsIn(ENTIDADES_DOCUMENTO)
  entidadTipo!: EntidadTipo;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione el registro asociado.' })
  entidadId?: string;
}

export class DocumentoEdicionDto extends DocumentoDatosDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class CriteriosDocumentoDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_CATEGORIA)
  categoria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_ETIQUETA)
  etiqueta?: string;

  @ApiPropertyOptional({ enum: ENTIDADES_DOCUMENTO })
  @IsOptional()
  @IsIn(ENTIDADES_DOCUMENTO)
  entidadTipo?: EntidadTipo;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  entidadId?: string;
}

export class VencimientoDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;

  @Fecha({ opcional: true })
  venceEl?: string | null;

  @ApiPropertyOptional({ default: ANTICIPACION_POR_DEFECTO })
  @IsOptional()
  @IsInt({ message: 'Ingrese un número de días.' })
  @Min(0)
  @Max(MAXIMO_ANTICIPACION, { message: `Use como máximo ${MAXIMO_ANTICIPACION} días.` })
  anticipacionDias: number = ANTICIPACION_POR_DEFECTO;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAXIMO_RESPONSABLES, {
    message: `Use como máximo ${MAXIMO_RESPONSABLES} responsables.`,
  })
  @IsUUID(undefined, { each: true, message: 'Seleccione personas de la empresa.' })
  responsables: string[] = [];
}

export class ResponsableDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class PersonaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class VersionDocumentoDto {
  @ApiProperty() id!: string;
  @ApiProperty() numero!: number;
  @ApiProperty() nombreArchivo!: string;
  @ApiProperty() tamano!: number;
  @ApiProperty() analisis!: string;
  @ApiProperty({ type: PersonaDto }) autor!: PersonaDto;
  @ApiProperty() fecha!: Date;
}

class AccionesDocumentoDto {
  @ApiProperty() editar!: boolean;
  @ApiProperty() eliminar!: boolean;
}

export class DocumentoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() categoria!: string;
  @ApiProperty({ type: [String] }) etiquetas!: string[];
  @ApiProperty({ enum: ENTIDADES_DOCUMENTO }) entidadTipo!: EntidadTipo;
  @ApiProperty() entidadId!: string;
  @ApiProperty() sensible!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, format: 'date', nullable: true }) venceEl!: string | null;
  @ApiProperty() anticipacionDias!: number;
  @ApiProperty({ type: [String] }) responsables!: string[];
  @ApiProperty({ type: PersonaDto }) creadoPor!: PersonaDto;
  @ApiProperty() fechaCreacion!: Date;
  @ApiProperty({ type: [VersionDocumentoDto] }) versiones!: VersionDocumentoDto[];
  @ApiProperty({ type: AccionesDocumentoDto }) acciones!: AccionesDocumentoDto;
}
