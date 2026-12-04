import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, Min, ValidateNested } from 'class-validator';
import { Texto } from '../../../shared/dto';
import { type Modulo, MODULOS } from '../../empresas';
import {
  type Alcance,
  ALCANCES,
  type Especial,
  ESPECIALES,
  type Operacion,
  OPERACIONES,
} from '../domain/permisos';

export class PermisoDto {
  @ApiProperty({ enum: MODULOS })
  @IsIn(MODULOS)
  modulo!: Modulo;

  @ApiProperty({ enum: OPERACIONES })
  @IsIn(OPERACIONES)
  operacion!: Operacion;

  @ApiProperty({ enum: ALCANCES })
  @IsIn(ALCANCES)
  alcance!: Alcance;
}

export class RolNuevoDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ type: [PermisoDto] })
  @IsArray()
  @ArrayMaxSize(MODULOS.length * OPERACIONES.length)
  @ValidateNested({ each: true })
  @Type(() => PermisoDto)
  permisos!: PermisoDto[];

  @ApiProperty({ enum: ESPECIALES, isArray: true })
  @IsArray()
  @IsIn(ESPECIALES, { each: true })
  especiales!: Especial[];
}

export class RolEdicionDto extends RolNuevoDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class RolDto extends RolNuevoDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true, type: String })
  clave!: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  usuarios!: number;
}

export class MiAccesoDto {
  @ApiProperty({ enum: MODULOS, isArray: true })
  modulos!: Modulo[];

  @ApiProperty({
    description: 'Clave `modulo.operacion` de cada permiso efectivo y su alcance.',
    type: 'object',
    additionalProperties: { type: 'string', enum: [...ALCANCES] },
  })
  permisos!: Record<string, Alcance>;

  @ApiProperty({ enum: ESPECIALES, isArray: true })
  especiales!: Especial[];

  @ApiProperty()
  auditorPuro!: boolean;
}
