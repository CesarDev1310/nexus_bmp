import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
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
import { ALCANCES, type AlcanceApi, LIMITE_MAXIMO } from '../domain/credencial';
import { EVENTOS_WEBHOOK, type EventoWebhook } from '../domain/webhook';

export class CredencialDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ enum: ALCANCES, isArray: true })
  @IsArray()
  @ArrayNotEmpty({ message: 'Elija al menos un alcance.' })
  @ArrayUnique()
  @IsIn(ALCANCES, { each: true, message: 'Alcance desconocido.' })
  alcances!: AlcanceApi[];

  @ApiProperty({ minimum: 1, maximum: LIMITE_MAXIMO })
  @IsInt({ message: 'Ingrese un número entero.' })
  @Min(1, { message: 'Debe ser al menos 1.' })
  @Max(LIMITE_MAXIMO, { message: `Use como máximo ${LIMITE_MAXIMO}.` })
  limiteMinuto!: number;

  @Fecha()
  venceEl!: string;
}

export class WebhookDto {
  @Texto()
  nombre!: string;

  @ApiProperty({ maxLength: 500 })
  @Recortar()
  @IsString({ message: 'Ingrese la dirección.' })
  @MaxLength(500)
  url!: string;

  @ApiProperty({ enum: EVENTOS_WEBHOOK, isArray: true })
  @IsArray()
  @ArrayNotEmpty({ message: 'Elija al menos un evento.' })
  @ArrayUnique()
  @IsIn(EVENTOS_WEBHOOK, { each: true, message: 'Evento desconocido.' })
  eventos!: EventoWebhook[];

  @ApiProperty()
  @IsBoolean()
  activo!: boolean;
}

export class WebhookEdicionDto extends WebhookDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;
}

export class CriteriosRegistroDto extends ConsultaPaginada {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  credencialId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  webhookId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  soloErrores?: boolean;
}

export class CredencialVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() terminacion!: string;
  @ApiProperty({ enum: ALCANCES, isArray: true }) alcances!: string[];
  @ApiProperty() limiteMinuto!: number;
  @ApiProperty({ format: 'date' }) venceEl!: string;
  @ApiProperty({ enum: ['Activa', 'Vencida', 'Revocada'] }) estado!: string;
  @ApiProperty({ type: String, format: 'date-time' }) fechaCreacion!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) rotadaEn!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) revocadaEn!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) ultimoUso!: Date | null;
}

export class WebhookVistaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() url!: string;
  @ApiProperty({ enum: EVENTOS_WEBHOOK, isArray: true }) eventos!: string[];
  @ApiProperty() activo!: boolean;
  @ApiProperty() version!: number;
}

export class EntregaDto {
  @ApiProperty() id!: string;
  @ApiProperty() webhookId!: string;
  @ApiProperty() webhook!: string;
  @ApiProperty() eventoId!: string;
  @ApiProperty() tipo!: string;
  @ApiProperty({ enum: ['Pendiente', 'Entregada', 'Fallida'] }) estado!: string;
  @ApiProperty() intentos!: number;
  @ApiProperty({ type: String, format: 'date-time' }) creada!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) terminada!: Date | null;
}

export class RegistroDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
  @ApiProperty({ type: String, nullable: true }) credencialId!: string | null;
  @ApiProperty({ type: String, nullable: true }) webhookId!: string | null;
  @ApiProperty() origen!: string;
  @ApiProperty() operacion!: string;
  @ApiProperty({ type: Number, nullable: true }) resultado!: number | null;
  @ApiProperty() exito!: boolean;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
}
