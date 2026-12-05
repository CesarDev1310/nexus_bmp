import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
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
  ValidateIf,
} from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import {
  ESTADOS_ACTIVO,
  type EstadoActivo,
  TIPOS_MANTENIMIENTO,
  type TipoMantenimiento,
} from '../domain/activo';
import {
  type Sentido,
  SENTIDOS,
  type TipoMovimiento,
  TIPOS_MOVIMIENTO,
} from '../domain/existencias';

const VERSION = { message: 'Indique la versión del registro.' };

/** `true` y `false` de la consulta; cualquier otra cosa se rechaza. */
const Booleano = () =>
  Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

const Opcional = (maximo: number) =>
  function (destino: object, propiedad: string) {
    ApiPropertyOptional({ maxLength: maximo })(destino, propiedad);
    IsOptional()(destino, propiedad);
    Recortar()(destino, propiedad);
    IsString({ message: 'Ingrese un texto.' })(destino, propiedad);
    MaxLength(maximo, { message: `Use como máximo ${maximo} caracteres.` })(destino, propiedad);
  };

export class AlmacenDto {
  @Texto(20)
  codigo!: string;

  @Texto()
  nombre!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(150, { each: true, message: 'Cada ubicación admite 150 caracteres.' })
  ubicaciones!: string[];

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

export class AlmacenEdicionDto extends AlmacenDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class AlmacenVistaDto extends AlmacenEdicionDto {
  @ApiProperty() id!: string;
}

export class ProductoDto {
  @Texto(40)
  sku!: string;

  @Texto()
  nombre!: string;

  @Opcional(150)
  categoria?: string;

  @Texto(20)
  unidad!: string;

  @ApiProperty({ minimum: 0, maximum: 3, description: 'Decimales que admite la cantidad.' })
  @IsInt({ message: 'Elija entre 0 y 3 decimales.' })
  @Min(0)
  @Max(3)
  decimales!: number;

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

export class ProductoEdicionDto extends ProductoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class ProductoVistaDto extends ProductoEdicionDto {
  @ApiProperty() id!: string;
}

export class ExistenciaDto {
  @ApiProperty() productoId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() producto!: string;
  @ApiProperty() unidad!: string;
  @ApiProperty() almacenId!: string;
  @ApiProperty() almacen!: string;
  @ApiProperty() cantidad!: string;
  @ApiProperty({ type: String, nullable: true }) minimo!: string | null;
  @ApiProperty({ type: String, nullable: true }) maximo!: string | null;
  @ApiProperty() bajoMinimo!: boolean;
}

export class ProductoDetalleDto extends ProductoVistaDto {
  @ApiProperty({ type: [ExistenciaDto] }) existencias!: ExistenciaDto[];
}

export class LimitesDto {
  @ApiProperty({ type: String, nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsString({ message: 'Ingrese un número.' })
  @MaxLength(20)
  minimo!: string | null;

  @ApiProperty({ type: String, nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsString({ message: 'Ingrese un número.' })
  @MaxLength(20)
  maximo!: string | null;
}

export class MovimientoNuevoDto {
  @ApiProperty({ enum: TIPOS_MOVIMIENTO })
  @IsIn(TIPOS_MOVIMIENTO, { message: 'Elija el tipo de movimiento.' })
  tipo!: TipoMovimiento;

  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'Elija un producto.' })
  productoId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'Elija un almacén.' })
  almacenId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID(undefined, { message: 'Elija el almacén de destino.' })
  destinoId?: string | null;

  @Texto(20)
  cantidad!: string;

  @ApiPropertyOptional({ enum: SENTIDOS, nullable: true })
  @IsOptional()
  @IsIn(SENTIDOS, { message: 'Indique si aumenta o disminuye.' })
  sentido?: Sentido | null;

  @Texto(500)
  motivo!: string;
}

export class ReversionDto {
  @Texto(500)
  motivo!: string;
}

export class AsientoDto {
  @ApiProperty() id!: string;
  @ApiProperty() operacionId!: string;
  @ApiProperty() productoId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() producto!: string;
  @ApiProperty() almacenId!: string;
  @ApiProperty() almacen!: string;
  @ApiProperty({ type: String, nullable: true }) otroAlmacenId!: string | null;
  @ApiProperty({ type: String, nullable: true }) otroAlmacen!: string | null;
  @ApiProperty({ enum: TIPOS_MOVIMIENTO }) tipo!: string;
  @ApiProperty() cantidad!: string;
  @ApiProperty() saldo!: string;
  @ApiProperty() motivo!: string;
  @ApiProperty() responsableId!: string;
  @ApiProperty() responsable!: string;
  @ApiProperty({ type: String, nullable: true }) revierteId!: string | null;
  @ApiProperty() revertido!: boolean;
  @ApiProperty() reversible!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
}

export class CriteriosProductoDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(150)
  categoria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Booleano()
  @IsBoolean()
  activo?: boolean;
}

export class CriteriosExistenciaDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productoId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  almacenId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Booleano()
  @IsBoolean()
  bajoMinimo?: boolean;
}

export class CriteriosKardexDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productoId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  almacenId?: string;

  @ApiPropertyOptional({ enum: TIPOS_MOVIMIENTO })
  @IsOptional()
  @IsIn(TIPOS_MOVIMIENTO)
  tipo?: TipoMovimiento;

  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsableId?: string;
}

export class ActivoDto {
  @Texto(40)
  codigo!: string;

  @Texto()
  descripcion!: string;

  @Opcional(150)
  serie?: string;

  @Opcional(150)
  ubicacion?: string;
}

export class ActivoEdicionDto extends ActivoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class CambioActivoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID(undefined, { message: 'Elija un usuario.' })
  responsableId?: string | null;

  @Opcional(MAXIMO_COMENTARIO)
  comentario?: string;
}

export class MantenimientoDto {
  @ApiProperty({ enum: TIPOS_MANTENIMIENTO })
  @IsIn(TIPOS_MANTENIMIENTO, { message: 'Elija el tipo de mantenimiento.' })
  tipo!: TipoMantenimiento;

  @Fecha()
  fecha!: string;

  @Texto(MAXIMO_COMENTARIO)
  detalle!: string;

  @Texto(20)
  costo!: string;
}

export class CriteriosActivoDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: ESTADOS_ACTIVO })
  @IsOptional()
  @IsIn(ESTADOS_ACTIVO)
  estado?: EstadoActivo;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @ApiPropertyOptional({ description: 'Área de quien lo tiene asignado.' })
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;
}

export class ReferenciaInventarioDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

const PAGINACION = ['pagina', 'tamano'] as const;

const Formato = () =>
  function (destino: object, propiedad: string) {
    ApiProperty({ enum: ['csv', 'xlsx'] })(destino, propiedad);
    IsIn(['csv', 'xlsx'])(destino, propiedad);
  };

export class ExportacionExistenciasDto extends OmitType(CriteriosExistenciaDto, PAGINACION) {
  @Formato()
  formato!: 'csv' | 'xlsx';
}

export class ExportacionMovimientosDto extends OmitType(CriteriosKardexDto, [
  ...PAGINACION,
  'buscar',
]) {
  @Formato()
  formato!: 'csv' | 'xlsx';
}

export class ExportacionActivosDto extends OmitType(CriteriosActivoDto, PAGINACION) {
  @Formato()
  formato!: 'csv' | 'xlsx';
}

export class OpcionesReporteDto {
  @ApiProperty({ type: [ReferenciaInventarioDto] }) almacenes!: ReferenciaInventarioDto[];
  @ApiProperty({ type: [ReferenciaInventarioDto] }) areas!: ReferenciaInventarioDto[];
  @ApiProperty({ type: [ReferenciaInventarioDto] }) responsables!: ReferenciaInventarioDto[];
}

export class ActivoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty() serie!: string;
  @ApiProperty() ubicacion!: string;
  @ApiProperty({ type: ReferenciaInventarioDto, nullable: true })
  responsable!: ReferenciaInventarioDto | null;
  @ApiProperty({ enum: ESTADOS_ACTIVO }) estado!: string;
  @ApiProperty({ type: [String] }) acciones!: string[];
  @ApiProperty() version!: number;
}

class EventoActivoDto {
  @ApiProperty() accion!: string;
  @ApiProperty() estado!: string;
  @ApiProperty({ type: ReferenciaInventarioDto, nullable: true })
  responsable!: ReferenciaInventarioDto | null;
  @ApiProperty() comentario!: string;
  @ApiProperty({ type: ReferenciaInventarioDto }) usuario!: ReferenciaInventarioDto;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
}

class MantenimientoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: TIPOS_MANTENIMIENTO }) tipo!: string;
  @ApiProperty({ format: 'date' }) fecha!: string;
  @ApiProperty() detalle!: string;
  @ApiProperty() costo!: string;
  @ApiProperty({ type: ReferenciaInventarioDto }) registradoPor!: ReferenciaInventarioDto;
  @ApiProperty({ type: String, format: 'date-time' }) fechaRegistro!: Date;
}

export class ActivoDetalleDto extends ActivoVistaDto {
  @ApiProperty() puedeEditar!: boolean;
  @ApiProperty({ type: [EventoActivoDto] }) historial!: EventoActivoDto[];
  @ApiProperty({ type: [MantenimientoVistaDto] }) mantenimientos!: MantenimientoVistaDto[];
}
