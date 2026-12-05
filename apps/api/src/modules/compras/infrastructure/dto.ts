import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { ESTADOS_COTIZACION } from '../domain/cotizacion';
import { ESTADOS_ORDEN, type EstadoOrden } from '../domain/orden';

const NUMERO = { message: 'Ingrese un número.' };
const VERSION = { message: 'Indique la versión del registro.' };

export class ProveedorDto {
  @Texto()
  razonSocial!: string;

  @Texto(20)
  identificador!: string;

  @Texto(2)
  pais!: string;

  @Texto()
  rubro!: string;

  @Texto()
  contactoNombre!: string;

  @ApiProperty({ format: 'email', maxLength: 254 })
  @Recortar()
  @IsEmail({}, { message: 'Ingrese un correo válido.' })
  @MaxLength(254)
  contactoCorreo!: string;

  @Texto(16)
  contactoTelefono!: string;

  @Texto()
  condicionesPago!: string;

  @ApiPropertyOptional({
    description: 'Sin indicarla se conserva; vacía la quita. Nunca se devuelve completa.',
  })
  @IsOptional()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(50)
  cuenta?: string;

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

export class ProveedorEdicionDto extends ProveedorDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class ProveedorVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() razonSocial!: string;
  @ApiProperty() identificador!: string;
  @ApiProperty() pais!: string;
  @ApiProperty() rubro!: string;
  @ApiProperty() contactoNombre!: string;
  @ApiProperty() contactoCorreo!: string;
  @ApiProperty() contactoTelefono!: string;
  @ApiProperty() condicionesPago!: string;
  @ApiProperty({ type: String, nullable: true }) cuenta!: string | null;
  @ApiProperty() activo!: boolean;
  @ApiProperty() version!: number;
}

export class CriteriosProveedorDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  activo?: boolean;
}

export class PedidoDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione una línea de la solicitud.' })
  lineaSolicitud!: string;

  @ApiProperty()
  @IsString(NUMERO)
  @MaxLength(20)
  cantidad!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(NUMERO)
  @MaxLength(20)
  precio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(NUMERO)
  @MaxLength(10)
  tasa?: string;
}

export class OrdenDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione un proveedor.' })
  proveedorId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(3)
  moneda?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(NUMERO)
  @MaxLength(25)
  tipoCambio?: string;

  @ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO })
  @IsOptional()
  @Recortar()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(MAXIMO_COMENTARIO)
  observaciones?: string;

  @ApiProperty({ type: [PedidoDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PedidoDto)
  lineas!: PedidoDto[];
}

export class OrdenNuevaDto extends OrdenDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione una solicitud de compra.' })
  solicitudId!: string;
}

export class OrdenEdicionDto extends OrdenDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class VersionDto {
  @ApiProperty()
  @IsInt(VERSION)
  @Min(1)
  version!: number;
}

export class MotivoDto extends VersionDto {
  @Texto(MAXIMO_COMENTARIO)
  motivo!: string;
}

export class CriteriosOrdenDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: ESTADOS_ORDEN })
  @IsOptional()
  @IsIn(ESTADOS_ORDEN)
  estado?: EstadoOrden;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  proveedorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  solicitudId?: string;
}

class ReferenciaOrdenDto {
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
}

class ProveedorOrdenDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() identificador!: string;
}

class PersonaOrdenDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class LineaOrdenDto {
  @ApiProperty() lineaSolicitud!: string;
  @ApiProperty() numero!: number;
  @ApiProperty({ enum: ['bien', 'servicio'] }) clase!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty() unidad!: string;
  @ApiProperty() cantidad!: string;
  @ApiProperty() precio!: string;
  @ApiProperty() tasa!: string;
  @ApiProperty() recibida!: string;
  @ApiProperty() total!: string;
  @ApiProperty() porRecibir!: string;
}

class AccionesOrdenDto {
  @ApiProperty() editar!: boolean;
  @ApiProperty() emitir!: boolean;
  @ApiProperty() anular!: boolean;
  @ApiProperty() cerrar!: boolean;
  @ApiProperty() recibir!: boolean;
}

export class OrdenVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
  @ApiProperty({ enum: ESTADOS_ORDEN }) estado!: string;
  @ApiProperty({ type: ReferenciaOrdenDto }) solicitud!: ReferenciaOrdenDto;
  @ApiProperty({ type: ProveedorOrdenDto }) proveedor!: ProveedorOrdenDto;
  @ApiProperty() moneda!: string;
  @ApiProperty({ type: String, nullable: true }) tipoCambio!: string | null;
  @ApiProperty() total!: string;
  @ApiProperty() totalBase!: string;
  @ApiProperty() observaciones!: string;
  @ApiProperty({ type: String, nullable: true }) motivo!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) emitidaEn!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty({ type: PersonaOrdenDto }) creadoPor!: PersonaOrdenDto;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [LineaOrdenDto] }) lineas!: LineaOrdenDto[];
  @ApiProperty({ type: AccionesOrdenDto }) acciones!: AccionesOrdenDto;
}

class LineaDisponibleDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['bien', 'servicio'] }) clase!: 'bien' | 'servicio';
  @ApiProperty() descripcion!: string;
  @ApiProperty() unidad!: string;
  @ApiProperty() cantidad!: string;
  @ApiProperty() precio!: string;
  @ApiProperty() tasa!: string;
  @ApiProperty() pendiente!: string;
}

export class CompraDisponibleDto {
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
  @ApiProperty() asunto!: string;
  @ApiProperty() moneda!: string;
  @ApiProperty({ type: String, nullable: true }) tipoCambio!: string | null;
  @ApiProperty() total!: string;
  @ApiProperty({ type: [LineaDisponibleDto] }) lineas!: LineaDisponibleDto[];
}

export class PeriodoCompraDto {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;
}

export class CriteriosReporteCompraDto extends ConsultaPaginada {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  proveedorId?: string;

  @ApiPropertyOptional({ description: 'De solicitud o de orden.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  estado?: string;
}

export class ExportacionComprasDto extends OmitType(CriteriosReporteCompraDto, [
  'pagina',
  'tamano',
  'buscar',
]) {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

class ReferenciaReporteDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

export class FilaCompraDto {
  @ApiProperty({ enum: ['Solicitud', 'Orden'] }) clase!: string;
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
  @ApiProperty({ format: 'date' }) fecha!: string;
  @ApiProperty({ type: ReferenciaReporteDto, nullable: true }) area!: ReferenciaReporteDto | null;
  @ApiProperty({ type: ReferenciaReporteDto }) responsable!: ReferenciaReporteDto;
  @ApiProperty({ type: ReferenciaReporteDto, nullable: true })
  proveedor!: ReferenciaReporteDto | null;
  @ApiProperty() estado!: string;
  @ApiProperty() moneda!: string;
  @ApiProperty() importe!: string;
  @ApiProperty() importeBase!: string;
}

class EstadoCompraDto {
  @ApiProperty() estado!: string;
  @ApiProperty() cantidad!: number;
  @ApiProperty() total!: string;
}

export class IndicadoresCompraDto {
  @ApiProperty() moneda!: string;
  @ApiProperty() emitido!: string;
  @ApiProperty({ type: [EstadoCompraDto] }) porEstado!: EstadoCompraDto[];
}

export class RecibidoDto {
  @ApiProperty({ description: 'Número de la línea en la orden.' })
  @IsInt({ message: 'Indique la línea de la orden.' })
  @Min(1)
  numero!: number;

  @ApiProperty()
  @IsString(NUMERO)
  @MaxLength(20)
  cantidad!: string;

  @ApiPropertyOptional({ description: 'Solo bienes inventariables.', nullable: true })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione un producto.' })
  productoId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID(undefined, { message: 'Seleccione un almacén.' })
  almacenId?: string | null;
}

export class RecepcionDto extends VersionDto {
  @Fecha()
  fecha!: string;

  @ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO })
  @IsOptional()
  @Recortar()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(MAXIMO_COMENTARIO)
  observaciones?: string;

  @ApiProperty({ type: [RecibidoDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RecibidoDto)
  lineas!: RecibidoDto[];
}

class LineaRecepcionDto {
  @ApiProperty() numero!: number;
  @ApiProperty() cantidad!: string;
  @ApiProperty({ type: String, nullable: true }) producto!: string | null;
  @ApiProperty({ type: String, nullable: true }) almacen!: string | null;
}

class RecepcionVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ format: 'date' }) fecha!: string;
  @ApiProperty() observaciones!: string;
  @ApiProperty({ type: PersonaOrdenDto }) registradoPor!: PersonaOrdenDto;
  @ApiProperty({ type: String, format: 'date-time' }) fechaRegistro!: Date;
  @ApiProperty({ type: [LineaRecepcionDto] }) lineas!: LineaRecepcionDto[];
}

export class OrdenDetalleDto extends OrdenVistaDto {
  @ApiProperty({ type: [RecepcionVistaDto] }) recepciones!: RecepcionVistaDto[];
}

export class CriteriosCotizacionDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione una solicitud de compra.' })
  solicitudId!: string;
}

export class CotizacionNuevaDto extends CriteriosCotizacionDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'Seleccione un proveedor.' })
  proveedorId!: string;
}

export class RespuestaCotizacionDto extends VersionDto {
  @ApiProperty()
  @IsString(NUMERO)
  @MaxLength(20)
  precio!: string;

  @Texto(3)
  moneda!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(NUMERO)
  @MaxLength(25)
  tipoCambio?: string;

  @ApiProperty({ minimum: 0, maximum: 3650 })
  @IsInt({ message: 'Ingrese los días de entrega.' })
  @Min(0)
  @Max(3650)
  plazoDias!: number;

  @Texto(MAXIMO_COMENTARIO)
  condiciones!: string;

  @Fecha()
  vigenteHasta!: string;
}

export class EleccionDto extends VersionDto {
  @ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO })
  @IsOptional()
  @Recortar()
  @IsString({ message: 'Ingrese un texto.' })
  @MaxLength(MAXIMO_COMENTARIO)
  justificacion?: string;
}

export class SolicitudCotizableDto {
  @ApiProperty() id!: string;
  @ApiProperty() codigo!: string;
  @ApiProperty() asunto!: string;
}

class SolicitudComparadaDto extends SolicitudCotizableDto {
  @ApiProperty() estado!: string;
  @ApiProperty({ type: String, nullable: true }) areaId!: string | null;
}

class ProveedorCotizacionDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class AccionesCotizacionDto {
  @ApiProperty() registrar!: boolean;
  @ApiProperty() elegir!: boolean;
}

class CotizacionVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: ProveedorCotizacionDto }) proveedor!: ProveedorCotizacionDto;
  @ApiProperty({ enum: ESTADOS_COTIZACION }) estado!: string;
  @ApiProperty({ type: String, nullable: true }) precio!: string | null;
  @ApiProperty({ type: String, nullable: true }) moneda!: string | null;
  @ApiProperty({ type: String, nullable: true }) tipoCambio!: string | null;
  @ApiProperty({ type: String, nullable: true }) precioBase!: string | null;
  @ApiProperty({ type: Number, nullable: true }) plazoDias!: number | null;
  @ApiProperty() condiciones!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) vigenteHasta!: string | null;
  @ApiProperty({ type: String, nullable: true }) justificacion!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) solicitadaEn!: Date;
  @ApiProperty() version!: number;
  @ApiProperty() vencida!: boolean;
  @ApiProperty() adjuntos!: number;
  @ApiProperty() menorPrecio!: boolean;
  @ApiProperty() menorPlazo!: boolean;
  @ApiProperty() exigeJustificacion!: boolean;
  @ApiProperty({ type: AccionesCotizacionDto }) acciones!: AccionesCotizacionDto;
}

export class ComparacionCotizacionesDto {
  @ApiProperty({ type: SolicitudComparadaDto }) solicitud!: SolicitudComparadaDto;
  @ApiProperty() monedaBase!: string;
  @ApiProperty() comparable!: boolean;
  @ApiProperty() puedeSolicitar!: boolean;
  @ApiProperty({ type: [CotizacionVistaDto] }) cotizaciones!: CotizacionVistaDto[];
}
