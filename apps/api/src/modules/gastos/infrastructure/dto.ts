import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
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
import { Fecha, MAXIMO_COMENTARIO, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { ESTADOS_GASTO, type EstadoGasto } from '../domain/gasto';
import { ESTADOS_PRESUPUESTO, type EstadoPresupuesto } from '../domain/presupuesto';

const VERSION = { message: 'Indique la versión del registro.' };

export class PeriodoDto {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;
}

export class CriteriosGastoDto extends ConsultaPaginada {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;

  @ApiPropertyOptional({ enum: ESTADOS_GASTO })
  @IsOptional()
  @IsIn(ESTADOS_GASTO)
  estado?: EstadoGasto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  centroCostoId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsableId?: string;
}

export class ExportacionGastosDto extends OmitType(CriteriosGastoDto, ['pagina', 'tamano']) {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

export class AnulacionGastoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;

  @Texto(MAXIMO_COMENTARIO)
  motivo!: string;
}

export class ElementoCatalogoDto {
  @Texto()
  nombre!: string;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Solo en categorías.' })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione un tipo de gasto.' })
  tipoId?: string | null;

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

export class ElementoCatalogoNuevoDto extends ElementoCatalogoDto {
  @ApiProperty({ enum: ['tipo', 'categoria'] })
  @IsIn(['tipo', 'categoria'])
  clase!: 'tipo' | 'categoria';
}

export class ElementoCatalogoEdicionDto extends ElementoCatalogoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class ElementoCatalogoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['tipo', 'categoria'] }) clase!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ type: String, nullable: true }) tipoId!: string | null;
  @ApiProperty() activo!: boolean;
  @ApiProperty() version!: number;
}

class ReferenciaGastoDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class RendicionDeGastoDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) codigo!: string | null;
  @ApiProperty() asunto!: string;
}

export class GastoVistaDto {
  @ApiProperty({ type: RendicionDeGastoDto, nullable: true })
  rendicion!: RendicionDeGastoDto | null;

  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) codigo!: string | null;
  @ApiProperty() asunto!: string;
  @ApiProperty({ enum: ESTADOS_GASTO }) estado!: string;
  @ApiProperty({ type: String, nullable: true }) fecha!: string | null;
  @ApiProperty({ type: ReferenciaGastoDto, nullable: true }) categoria!: ReferenciaGastoDto | null;
  @ApiProperty({ type: String, nullable: true }) tipo!: string | null;
  @ApiProperty({ type: ReferenciaGastoDto, nullable: true }) area!: ReferenciaGastoDto | null;
  @ApiProperty({ type: ReferenciaGastoDto, nullable: true })
  centroCosto!: ReferenciaGastoDto | null;
  @ApiProperty({ type: String, nullable: true }) proveedor!: string | null;
  @ApiProperty({ type: String, nullable: true }) numeroComprobante!: string | null;
  @ApiProperty({ type: String, nullable: true }) importe!: string | null;
  @ApiProperty({ type: String, nullable: true }) moneda!: string | null;
  @ApiProperty({ type: String, nullable: true }) tipoCambio!: string | null;
  @ApiProperty({ type: String, nullable: true }) importeBase!: string | null;
  @ApiProperty({ type: ReferenciaGastoDto }) responsable!: ReferenciaGastoDto;
  @ApiProperty({ format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty() version!: number;
}

class DuplicadoDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) codigo!: string | null;
  @ApiProperty() estado!: string;
  @ApiProperty({ type: String, nullable: true }) fecha!: string | null;
}

class AccionesGastoDto {
  @ApiProperty() anular!: boolean;
}

export class GastoDetalleDto extends GastoVistaDto {
  @ApiProperty({ type: [DuplicadoDto] }) duplicados!: DuplicadoDto[];
  @ApiProperty({ type: AccionesGastoDto }) acciones!: AccionesGastoDto;
}

class CategoriaOpcionDto extends ReferenciaGastoDto {
  @ApiProperty() tipo!: string;
}

class CentroOpcionDto extends ReferenciaGastoDto {
  @ApiProperty() codigo!: string;
}

export class OpcionesGastoDto {
  @ApiProperty({ type: [CategoriaOpcionDto] }) categorias!: CategoriaOpcionDto[];
  @ApiProperty({ type: [ReferenciaGastoDto] }) areas!: ReferenciaGastoDto[];
  @ApiProperty({ type: [CentroOpcionDto] }) centros!: CentroOpcionDto[];
}

class BarraDto {
  @ApiProperty() nombre!: string;
  @ApiProperty() total!: string;
}

export class IndicadoresGastoDto {
  @ApiProperty() moneda!: string;
  @ApiProperty() total!: string;
  @ApiProperty({ type: [BarraDto] }) porMes!: BarraDto[];
  @ApiProperty({ type: [BarraDto] }) porArea!: BarraDto[];
  @ApiProperty({ type: [BarraDto] }) porCategoria!: BarraDto[];
}

export class RendiblesDto {
  @ApiPropertyOptional({ description: 'Incluye los que ya tiene esta rendición.' })
  @IsOptional()
  @IsUUID()
  rendicionId?: string;
}

export class RendicionDetalleDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) codigo!: string | null;
  @ApiProperty() asunto!: string;
  @ApiProperty() estado!: string;
  @ApiProperty() moneda!: string;
  @ApiProperty() total!: string;
  @ApiProperty({ type: [GastoVistaDto] }) gastos!: GastoVistaDto[];
}

export class CriteriosPresupuestoDto {
  @ApiPropertyOptional({ description: 'Un año o un mes.' })
  @IsOptional()
  @IsString()
  @MaxLength(7)
  periodo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @ApiPropertyOptional({ enum: ESTADOS_PRESUPUESTO })
  @IsOptional()
  @IsIn(ESTADOS_PRESUPUESTO)
  estado?: EstadoPresupuesto;
}

export class ExportacionPresupuestosDto extends CriteriosPresupuestoDto {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

export class MontoDto {
  @ApiProperty()
  @IsString({ message: 'Ingrese un número.' })
  @MaxLength(20)
  monto!: string;
}

export class PresupuestoNuevoDto extends MontoDto {
  @Texto(7)
  periodo!: string;

  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione un área.' })
  areaId!: string;

  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione una categoría.' })
  categoriaId!: string;
}

export class PresupuestoCambioDto extends MontoDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class PresupuestoAprobacionDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class UmbralesDto {
  @ApiProperty({ type: [Number], description: 'Porcentajes que avisan.' })
  @IsArray()
  @ArrayMaxSize(10)
  @IsInt({ each: true, message: 'Ingrese porcentajes enteros.' })
  @Min(1, { each: true })
  @Max(1000, { each: true })
  umbrales!: number[];
}

class ReferenciaPresupuestoDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class AccionesPresupuestoDto {
  @ApiProperty() editar!: boolean;
  @ApiProperty() reemplazar!: boolean;
  @ApiProperty() aprobar!: boolean;
}

class PresupuestoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() periodo!: string;
  @ApiProperty({ type: ReferenciaPresupuestoDto }) area!: ReferenciaPresupuestoDto;
  @ApiProperty({ type: ReferenciaPresupuestoDto }) categoria!: ReferenciaPresupuestoDto;
  @ApiProperty() monto!: string;
  @ApiProperty({ enum: ESTADOS_PRESUPUESTO }) estado!: string;
  @ApiProperty({ type: ReferenciaPresupuestoDto }) creadoPor!: ReferenciaPresupuestoDto;
  @ApiProperty({ type: ReferenciaPresupuestoDto, nullable: true })
  aprobadoPor!: ReferenciaPresupuestoDto | null;
  @ApiProperty() ejecutado!: string;
  @ApiProperty() saldo!: string;
  @ApiProperty({ type: String, nullable: true }) porcentaje!: string | null;
  @ApiProperty() sobregiro!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ type: AccionesPresupuestoDto }) acciones!: AccionesPresupuestoDto;
}

export class PresupuestosDto {
  @ApiProperty() moneda!: string;
  @ApiProperty({ type: [Number] }) umbrales!: number[];
  @ApiProperty() puedeGestionar!: boolean;
  @ApiProperty({ type: [PresupuestoVistaDto] }) elementos!: PresupuestoVistaDto[];
}

export class EventoPresupuestoDto {
  @ApiProperty({ enum: ['creacion', 'modificacion', 'aprobacion', 'reemplazo'] }) accion!: string;
  @ApiProperty() monto!: string;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
  @ApiProperty({ type: ReferenciaPresupuestoDto }) usuario!: ReferenciaPresupuestoDto;
}
