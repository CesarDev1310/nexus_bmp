import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Fecha, MAXIMO_COMENTARIO, MAXIMO_NOMBRE, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import { BANDEJAS, type Bandeja } from '../application/consultas.service';
import { ORDENES, type Orden } from '../application/repositorios';
import { TIPOS_CAMPO, type TipoCampo, type Valores } from '../domain/campos';
import { TIPOS_APROBADOR, type TipoAprobador } from '../domain/flujo';
import { ESTADOS_SOLICITUD, type EstadoSolicitud } from '../domain/solicitud';

const IDENTIFICADOR = /^[a-z0-9_-]{1,50}$/i;

/** Límite de un campo: número en importes y textos, fecha `AAAA-MM-DD` en fechas. */
const esLimite = (_: unknown, valor: unknown) =>
  valor !== undefined && valor !== null && typeof valor !== 'number';

export class CampoDto {
  @ApiProperty({ pattern: IDENTIFICADOR.source })
  @Matches(IDENTIFICADOR, { message: 'Identificador de campo no válido.' })
  id!: string;

  @Texto()
  etiqueta!: string;

  @ApiProperty({ enum: TIPOS_CAMPO })
  @IsIn(TIPOS_CAMPO)
  tipo!: TipoCampo;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_NOMBRE)
  ayuda?: string | null;

  @ApiProperty()
  @IsBoolean()
  obligatorio!: boolean;

  @ApiPropertyOptional({ nullable: true, oneOf: [{ type: 'number' }, { type: 'string' }] })
  @ValidateIf(esLimite)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Límite no válido.' })
  minimo?: number | string | null;

  @ApiPropertyOptional({ nullable: true, oneOf: [{ type: 'number' }, { type: 'string' }] })
  @ValidateIf(esLimite)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Límite no válido.' })
  maximo?: number | string | null;

  @ApiPropertyOptional({ nullable: true, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(MAXIMO_NOMBRE, { each: true })
  opciones?: string[] | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsBoolean()
  principal?: boolean | null;
}

export class AdjuntoRequeridoDto {
  @ApiProperty({ pattern: IDENTIFICADOR.source })
  @Matches(IDENTIFICADOR, { message: 'Identificador de adjunto no válido.' })
  id!: string;

  @Texto()
  nombre!: string;

  @ApiProperty()
  @IsBoolean()
  obligatorio!: boolean;
}

export class TipoDto {
  @Texto()
  nombre!: string;

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;

  // El tope de 50 campos lo informa el dominio con su motivo.
  @ApiProperty({ type: [CampoDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CampoDto)
  campos!: CampoDto[];

  @ApiProperty({ type: [AdjuntoRequeridoDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AdjuntoRequeridoDto)
  adjuntos!: AdjuntoRequeridoDto[];
}

export class VersionDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class TipoEdicionDto extends TipoDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class EtapaDto {
  @ApiProperty({ enum: TIPOS_APROBADOR })
  @IsIn(TIPOS_APROBADOR)
  tipo!: TipoAprobador;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  usuarioId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  rolId?: string | null;

  @ApiPropertyOptional({ nullable: true, enum: ['area', 'empresa'] })
  @IsOptional()
  @IsIn(['area', 'empresa'])
  ambito?: 'area' | 'empresa' | null;

  @ApiPropertyOptional({ nullable: true, description: 'Horas calendario, de 1 a 720.' })
  @IsOptional()
  @IsInt({ message: 'El plazo se indica en horas enteras.' })
  plazoHoras?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Días hábiles, de 1 a 30.' })
  @IsOptional()
  @IsInt({ message: 'El plazo se indica en días enteros.' })
  plazoDias?: number | null;
}

export class RutaDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  areaIds!: string[];

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Incluido.' })
  @IsOptional()
  @IsString()
  importeDesde!: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Excluido.' })
  @IsOptional()
  @IsString()
  importeHasta!: string | null;

  @ApiProperty({ type: [EtapaDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => EtapaDto)
  etapas!: EtapaDto[];
}

export class FlujoDto extends VersionDto {
  @ApiProperty({ type: [EtapaDto], description: 'Ruta por defecto.' })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => EtapaDto)
  etapas!: EtapaDto[];

  @ApiPropertyOptional({ type: [RutaDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RutaDto)
  rutas?: RutaDto[];
}

export class SimulacionDto {
  @ApiProperty({ type: [EtapaDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => EtapaDto)
  etapas!: EtapaDto[];

  @ApiPropertyOptional({ type: [RutaDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RutaDto)
  rutas?: RutaDto[];

  @ApiProperty()
  @IsUUID(undefined, { message: 'Elija quién haría la solicitud.' })
  solicitanteId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,15}(\.\d{1,2})?$/, { message: 'Indique el importe con hasta 2 decimales.' })
  importe?: string;

  @ApiPropertyOptional({ description: 'ISO 4217; por defecto la moneda base.' })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, { message: 'Use un código de moneda ISO 4217.' })
  moneda?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,12}(\.\d{1,6})?$/, {
    message: 'Indique el tipo de cambio con hasta 6 decimales.',
  })
  tipoCambio?: string;
}

export class SolicitudNuevaDto {
  @ApiProperty()
  @IsUUID()
  tipoId!: string;

  @ApiPropertyOptional({ maxLength: MAXIMO_NOMBRE })
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_NOMBRE)
  asunto?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  valores?: Valores;
}

export class BorradorDto extends VersionDto {
  @ApiProperty({ maxLength: MAXIMO_NOMBRE })
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_NOMBRE)
  asunto!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsDefined()
  @IsObject()
  valores!: Valores;
}

function Comentario(descripcion: string) {
  return (destino: object, propiedad: string) => {
    ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO, description: descripcion })(
      destino,
      propiedad,
    );
    IsOptional()(destino, propiedad);
    Recortar()(destino, propiedad);
    IsString()(destino, propiedad);
    MaxLength(MAXIMO_COMENTARIO, {
      message: `Use como máximo ${MAXIMO_COMENTARIO} caracteres.`,
    })(destino, propiedad);
  };
}

export class ReenvioDto extends VersionDto {
  @Comentario('Obligatoria si no cambia nada.')
  respuesta?: string;
}

export class CancelacionDto extends VersionDto {
  @Comentario('Obligatorio si la solicitud ya tiene código.')
  motivo?: string;
}

export class DecisionDto extends VersionDto {
  @Comentario('De 10 a 2000 caracteres para rechazar u observar.')
  comentario?: string;
}

export class AnulacionDto extends VersionDto {
  @Texto(MAXIMO_COMENTARIO)
  motivo!: string;
}

/** HU-057 CA2: el contenido completo y el motivo. */
export class ModificacionCerradaDto extends BorradorDto {
  @Texto(MAXIMO_COMENTARIO)
  motivo!: string;
}

export class ReasignacionDto extends AnulacionDto {
  @ApiProperty()
  @IsUUID()
  aprobadorId!: string;
}

export class CriteriosDto extends ConsultaPaginada {
  @ApiPropertyOptional()
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(30)
  codigo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tipoId?: string;

  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD })
  @IsOptional()
  @IsIn(ESTADOS_SOLICITUD)
  estado?: EstadoSolicitud;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use el formato AAAA-MM-DD.' })
  @IsDateString()
  desde?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use el formato AAAA-MM-DD.' })
  @IsDateString()
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  solicitanteId?: string;

  @ApiPropertyOptional({ description: 'Con etapa asignada o ya decidida por esa persona.' })
  @IsOptional()
  @IsUUID()
  aprobadorId?: string;

  @ApiPropertyOptional({ description: 'Con una etapa pendiente de esa persona.' })
  @IsOptional()
  @IsUUID()
  pendienteDe?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  vencida?: boolean;

  @ApiPropertyOptional({ enum: BANDEJAS })
  @IsOptional()
  @IsIn(BANDEJAS)
  bandeja?: Bandeja;

  @ApiPropertyOptional({ enum: ORDENES, default: 'reciente' })
  @IsOptional()
  @IsIn(ORDENES)
  orden: Orden = 'reciente';
}

/** HU-016: filtros del panel. */
export class ResumenCriteriosDto {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD })
  @IsOptional()
  @IsIn(ESTADOS_SOLICITUD)
  estado?: EstadoSolicitud;
}

/** HU-043. */
export class IndicadoresCriteriosDto {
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
  tipoId?: string;
}

export class IndicadorDto {
  @ApiProperty() decididas!: number;
  @ApiProperty({ type: Number, nullable: true }) promedioHoras!: number | null;
  @ApiProperty({ type: Number, nullable: true }) medianaHoras!: number | null;
  @ApiProperty() enPlazo!: number;
  @ApiProperty({ description: 'Decididas con plazo más pendientes vencidas.' })
  medibles!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'De 0 a 1; nulo sin información.' })
  cumplimiento!: number | null;
}

export class FilaIndicadorDto extends IndicadorDto {
  @ApiProperty({ type: String, nullable: true }) id!: string | null;
  @ApiProperty() nombre!: string;
}

export class IndicadoresDto {
  @ApiProperty() actualizado!: Date;
  @ApiProperty({ type: IndicadorDto }) total!: IndicadorDto;
  @ApiProperty({ type: [FilaIndicadorDto] }) porTipo!: FilaIndicadorDto[];
  @ApiProperty({ type: [FilaIndicadorDto] }) porArea!: FilaIndicadorDto[];
  @ApiProperty({ type: [FilaIndicadorDto] }) porAprobador!: FilaIndicadorDto[];
}

export class ExportacionNuevaDto extends CriteriosDto {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

export class AdjuntoNuevoDto {
  @ApiPropertyOptional({ description: 'Identificador del adjunto que pide el tipo.' })
  @IsOptional()
  @Matches(IDENTIFICADOR)
  requisito?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  sensible?: boolean;
}

export class SensibleDto {
  @ApiProperty()
  @IsBoolean()
  sensible!: boolean;

  @Comentario('Obligatorio para quitar la marca después del envío.')
  motivo?: string;
}

export class ReferenciaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

export class TipoVistaDto {
  @ApiProperty() id!: string;
  /** Distinto de null en los tipos que trae la plataforma. */
  @ApiProperty({ nullable: true, type: String, enum: ['compra', 'gasto', 'rendicion'] })
  sistema!: string | null;
  @ApiProperty() nombre!: string;
  @ApiProperty() activo!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty() versionFormulario!: number;
  @ApiProperty() conFlujo!: boolean;
  @ApiProperty({ type: [CampoDto] }) campos!: CampoDto[];
  @ApiProperty({ type: [AdjuntoRequeridoDto] }) adjuntos!: AdjuntoRequeridoDto[];
  @ApiProperty({ type: [EtapaDto], nullable: true }) etapas!: EtapaDto[] | null;
  @ApiProperty({ type: [RutaDto], nullable: true }) rutas!: RutaDto[] | null;
}

class ResumenSolicitudDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) codigo!: string | null;
  @ApiProperty() asunto!: string;
  @ApiProperty({ type: ReferenciaDto }) tipo!: ReferenciaDto;
  @ApiProperty({ enum: ESTADOS_SOLICITUD }) estado!: EstadoSolicitud;
  @ApiProperty({ type: ReferenciaDto }) solicitante!: ReferenciaDto;
  @ApiProperty({ type: ReferenciaDto, nullable: true }) area!: ReferenciaDto | null;
  @ApiProperty({ nullable: true, type: String }) importe!: string | null;
  @ApiProperty({ nullable: true, type: String }) moneda!: string | null;
  @ApiProperty({ nullable: true, type: String }) tipoCambio!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) fechaEnvio!: Date | null;
  @ApiProperty() version!: number;
}

export class ElementoSolicitudDto extends ResumenSolicitudDto {
  @ApiProperty({ type: [ReferenciaDto] }) aprobadores!: ReferenciaDto[];
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) venceEn!: Date | null;
  @ApiProperty() vencida!: boolean;
}

class FormularioDto {
  @ApiProperty({ type: [CampoDto] }) campos!: CampoDto[];
  @ApiProperty({ type: [AdjuntoRequeridoDto] }) adjuntos!: AdjuntoRequeridoDto[];
}

class AdjuntoVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) requisito!: string | null;
  @ApiProperty() nombre!: string;
  @ApiProperty() tipo!: string;
  @ApiProperty() tamano!: number;
  @ApiProperty({ enum: ['Pendiente', 'Limpio', 'Infectado'] }) analisis!: string;
  @ApiProperty() sensible!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) retiradoEn!: Date | null;
}

class DelegacionEtapaDto {
  @ApiProperty({ type: ReferenciaDto }) delegado!: ReferenciaDto;
  @ApiProperty({ type: ReferenciaDto }) titular!: ReferenciaDto;
}

class EtapaVistaDto {
  @ApiProperty({ type: [DelegacionEtapaDto] }) delegaciones!: DelegacionEtapaDto[];
  @ApiProperty() numero!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [ReferenciaDto] }) aprobadores!: ReferenciaDto[];
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) venceEn!: Date | null;
  @ApiProperty() vencida!: boolean;
  @ApiProperty() sinAprobador!: boolean;
}

class EventoDto {
  @ApiProperty() tipo!: string;
  @ApiProperty({ type: ReferenciaDto, nullable: true }) usuario!: ReferenciaDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
  @ApiProperty() ronda!: number;
  @ApiProperty({ nullable: true, type: Number }) etapa!: number | null;
  @ApiProperty({ nullable: true, type: String }) comentario!: string | null;
  @ApiProperty({ type: ReferenciaDto, nullable: true }) enNombreDe!: ReferenciaDto | null;
  @ApiProperty({ type: [String] }) cambios!: string[];
  @ApiProperty({ type: [ReferenciaDto] }) de!: ReferenciaDto[];
  @ApiProperty({ type: [ReferenciaDto] }) a!: ReferenciaDto[];
}

class AccionesDto {
  @ApiProperty() editar!: boolean;
  @ApiProperty() enviar!: boolean;
  @ApiProperty() reenviar!: boolean;
  @ApiProperty() cancelar!: boolean;
  @ApiProperty() decidir!: boolean;
  @ApiProperty() anular!: boolean;
  @ApiProperty() reasignar!: boolean;
  @ApiProperty() cerrar!: boolean;
  @ApiProperty() modificarCerrada!: boolean;
}

export class DetalleSolicitudDto extends ResumenSolicitudDto {
  @ApiProperty({ type: 'object', additionalProperties: true }) valores!: Valores;
  @ApiProperty({ type: FormularioDto }) formulario!: FormularioDto;
  @ApiProperty({ type: [AdjuntoVistaDto] }) adjuntos!: AdjuntoVistaDto[];
  @ApiProperty({ type: EtapaVistaDto, nullable: true }) etapa!: EtapaVistaDto | null;
  @ApiProperty({ type: [EventoDto] }) eventos!: EventoDto[];
  @ApiProperty({ type: AccionesDto }) acciones!: AccionesDto;
  @ApiProperty() soloLectura!: boolean;
}

export class OpcionesDto {
  @ApiProperty({ type: [ReferenciaDto] }) tipos!: ReferenciaDto[];
  @ApiProperty({ type: [ReferenciaDto] }) areas!: ReferenciaDto[];
  @ApiProperty({ type: [ReferenciaDto] }) solicitantes!: ReferenciaDto[];
  @ApiProperty({ type: [ReferenciaDto] }) aprobadores!: ReferenciaDto[];
}

export class ResumenDto {
  @ApiProperty() pendientes!: number;
  @ApiProperty() observadas!: number;
  @ApiProperty() aprobadas!: number;
  @ApiProperty() rechazadas!: number;
  @ApiProperty({ description: 'Marca sobre las pendientes; no se suma al total.' })
  vencidas!: number;
  @ApiProperty() total!: number;
  @ApiProperty() porAprobar!: number;
  @ApiProperty() actualizado!: Date;
}

class EtapaSimuladaDto {
  @ApiProperty() numero!: number;
  @ApiProperty({ type: [ReferenciaDto] }) aprobadores!: ReferenciaDto[];
  @ApiProperty() origen!: string;
  @ApiProperty({ nullable: true, type: Number }) plazoHoras!: number | null;
  @ApiProperty({ nullable: true, type: Number }) plazoDias!: number | null;
}

export class SimulacionVistaDto {
  @ApiProperty({ nullable: true, type: String }) ruta!: string | null;
  @ApiProperty({ nullable: true, type: String }) importeBase!: string | null;
  @ApiProperty() monedaBase!: string;
  @ApiProperty({ type: [EtapaSimuladaDto] }) etapas!: EtapaSimuladaDto[];
}
