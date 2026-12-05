import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  MaxLength,
  Min,
} from 'class-validator';
import { MAXIMO_COMENTARIO, Recortar, Texto } from '../../../shared/dto';
import { ConsultaPaginada } from '../../../shared/paginacion';
import type { EstadoUsuario } from '../application/usuarios.service';

export const ESTADOS_USUARIO = ['Invitado', 'Activo', 'Inactivo', 'Bloqueado'] as const;

function Referencia() {
  return (destino: object, propiedad: string) => {
    ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })(destino, propiedad);
    IsOptional()(destino, propiedad);
    IsUUID(undefined, { message: 'Seleccione una opción válida.' })(destino, propiedad);
  };
}

function Version() {
  return (destino: object, propiedad: string) => {
    ApiProperty()(destino, propiedad);
    IsInt()(destino, propiedad);
    Min(1)(destino, propiedad);
  };
}

export class AreaNuevaDto {
  @Texto()
  nombre!: string;

  @Referencia()
  padreId: string | null = null;

  @Referencia()
  jefeId: string | null = null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  activa: boolean = true;
}

export class AreaEdicionDto extends AreaNuevaDto {
  @Version()
  version!: number;
}

export class AreaDto extends AreaEdicionDto {
  @ApiProperty() id!: string;
  @ApiProperty() nivel!: number;
}

export class CargoNuevoDto {
  @Texto()
  nombre!: string;

  @Referencia()
  superiorId: string | null = null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  activo: boolean = true;
}

export class CargoEdicionDto extends CargoNuevoDto {
  @Version()
  version!: number;
}

export class CargoDto extends CargoEdicionDto {
  @ApiProperty() id!: string;
}

class DatosPersonaDto {
  @Texto()
  nombres!: string;

  @Texto()
  apellidos!: string;

  @Referencia()
  areaId: string | null = null;

  @Referencia()
  cargoId: string | null = null;
}

export class InvitacionDto extends DatosPersonaDto {
  @ApiProperty({ maxLength: 254 })
  @Recortar()
  @IsEmail({}, { message: 'Ingrese un correo válido.' })
  @MaxLength(254)
  correo!: string;

  @ApiPropertyOptional({ type: [String], description: 'Colaborador se añade solo.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  rolIds: string[] = [];
}

export class PersonaEdicionDto extends DatosPersonaDto {
  @Version()
  version!: number;
}

export class PerfilEdicionDto {
  @Texto()
  nombres!: string;

  @Texto()
  apellidos!: string;

  @Version()
  version!: number;
}

export class RolesUsuarioDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  rolIds!: string[];
}

export class InhabilitacionDto {
  @ApiPropertyOptional({ description: 'Continúa sin reemplazar sus responsabilidades.' })
  @IsOptional()
  @IsBoolean()
  urgente?: boolean;

  @ApiPropertyOptional({ maxLength: MAXIMO_COMENTARIO })
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_COMENTARIO)
  motivo?: string;
}

export class MotivoAccionDto {
  @Texto(500)
  motivo!: string;
}

export class ConsultaUsuariosDto extends ConsultaPaginada {
  @ApiPropertyOptional({ enum: ESTADOS_USUARIO })
  @IsOptional()
  @IsIn(ESTADOS_USUARIO)
  estado?: EstadoUsuario;
}

export class RolAsignadoDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ type: String, nullable: true }) clave!: string | null;
}

export class UsuarioEmpresaDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombres!: string;
  @ApiProperty() apellidos!: string;
  @ApiProperty() correo!: string;
  @ApiProperty({ enum: ESTADOS_USUARIO }) estado!: EstadoUsuario;
  @ApiProperty() bloqueadoTemporalmente!: boolean;
  @ApiProperty({ type: String, nullable: true }) areaId!: string | null;
  @ApiProperty({ type: String, nullable: true }) cargoId!: string | null;
  @ApiProperty({ type: [RolAsignadoDto] }) roles!: RolAsignadoDto[];
  @ApiProperty() mfaActivo!: boolean;
  @ApiProperty() anonimizado!: boolean;
  @ApiProperty() version!: number;
}

export class AlertaOrganizacionDto {
  @ApiProperty() id!: string;
  @ApiProperty() usuarioId!: string;
  @ApiProperty({ type: [String] }) pendientes!: string[];
  @ApiProperty() motivo!: string;
  @ApiProperty() fechaCreacion!: Date;
  @ApiProperty({ type: Date, nullable: true }) resueltaEn!: Date | null;
}
