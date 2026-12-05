import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { ESTADOS_GASTO, type EstadoGasto } from '../domain/gasto';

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

export class GastoVistaDto {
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
