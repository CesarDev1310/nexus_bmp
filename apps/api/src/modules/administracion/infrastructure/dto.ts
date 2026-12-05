import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Fecha, Recortar, Texto } from '../../../shared/dto';
import {
  type EstadoEmpresa,
  FORMATOS_FECHA,
  IDIOMAS,
  MAXIMO_FERIADOS,
  type Modulo,
  MODULOS,
} from '../../empresas';

const ESTADOS_EMPRESA = ['Activa', 'Suspendida', 'Desactivada'] as const;

function Correo() {
  return (destino: object, propiedad: string) => {
    ApiProperty({ maxLength: 254 })(destino, propiedad);
    Recortar()(destino, propiedad);
    MaxLength(254)(destino, propiedad);
    IsEmail({}, { message: 'Ingrese un correo válido.' })(destino, propiedad);
  };
}

export class EmpresaNuevaDto {
  @Texto()
  razonSocial!: string;

  @Texto()
  nombreComercial!: string;

  @Texto(30)
  identificadorTributario!: string;

  @Texto(2, { description: 'ISO 3166-1 alfa-2.' })
  pais!: string;

  @Texto()
  direccion!: string;

  @Texto(3, { description: 'ISO 4217.' })
  moneda!: string;

  @Texto(64, { description: 'Zona IANA.' })
  zonaHoraria!: string;

  @Correo()
  correoContacto!: string;

  @Texto(16, { description: 'E.164.' })
  telefonoContacto!: string;
}

export class EmpresaEdicionDto extends EmpresaNuevaDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class EmpresaDetalleDto extends EmpresaEdicionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ESTADOS_EMPRESA }) estado!: EstadoEmpresa;
  @ApiProperty({ enum: MODULOS, isArray: true }) modulos!: Modulo[];
  @ApiProperty() formatoFecha!: string;
  @ApiProperty() idioma!: string;
  @ApiProperty() prefijoSolicitud!: string;
  @ApiProperty() prefijoOrden!: string;
  @ApiProperty() toleranciaOrdenes!: string;
  @ApiProperty({ type: String, nullable: true }) aprobadorRespaldoId!: string | null;
  @ApiProperty() tieneLogo!: boolean;
}

export class CambioEstadoDto {
  @ApiProperty({ enum: ESTADOS_EMPRESA })
  @IsIn(ESTADOS_EMPRESA)
  estado!: EstadoEmpresa;

  @Texto(500)
  motivo!: string;
}

export class ModulosDto {
  @ApiProperty({ enum: MODULOS, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(MODULOS, { each: true })
  modulos!: Modulo[];
}

export class EstadoModuloDto {
  @ApiProperty({ enum: MODULOS }) modulo!: Modulo;
  @ApiProperty() habilitado!: boolean;
  @ApiProperty() procesosAbiertos!: number;
}

export class AdministradorNuevoDto {
  @Texto()
  nombres!: string;

  @Texto()
  apellidos!: string;

  @Correo()
  correo!: string;
}

export class ParametrosDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;

  @ApiProperty({ enum: FORMATOS_FECHA })
  @IsIn(FORMATOS_FECHA)
  formatoFecha!: string;

  @Texto(64)
  zonaHoraria!: string;

  @ApiProperty({ enum: IDIOMAS })
  @IsIn(IDIOMAS)
  idioma!: string;

  @Texto(20)
  prefijoSolicitud!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(20)
  prefijoOrden?: string;

  @ApiPropertyOptional({ description: 'Porcentaje, de 0 a 100.' })
  @IsOptional()
  @IsString({ message: 'Ingrese un número.' })
  @MaxLength(10)
  toleranciaOrdenes?: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione un usuario válido.' })
  aprobadorRespaldoId: string | null = null;
}

export class FeriadoDto {
  @Fecha()
  fecha!: string;

  @Texto()
  nombre!: string;
}

export class CalendarioDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;

  @ApiProperty({ type: [Number], description: '1 = lunes … 7 = domingo.' })
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  diasLaborables!: number[];

  @ApiProperty({ type: [FeriadoDto] })
  @IsArray()
  @ArrayMaxSize(MAXIMO_FERIADOS, { message: `Registre como máximo ${MAXIMO_FERIADOS} feriados.` })
  @ValidateNested({ each: true })
  @Type(() => FeriadoDto)
  feriados!: FeriadoDto[];
}

export class CalendarioVistaDto extends CalendarioDto {
  @ApiProperty() zonaHoraria!: string;
}
