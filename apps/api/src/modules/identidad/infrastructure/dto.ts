import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CredencialesDto {
  @ApiProperty({ maxLength: 254 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Ingrese su correo.' })
  @IsNotEmpty({ message: 'Ingrese su correo.' })
  @MaxLength(254, { message: 'El correo es demasiado largo.' })
  correo!: string;

  // La contraseña no se recorta: los espacios forman parte de ella.
  @ApiProperty({ maxLength: 128 })
  @IsString({ message: 'Ingrese su contraseña.' })
  @IsNotEmpty({ message: 'Ingrese su contraseña.' })
  @MaxLength(128, { message: 'La contraseña es demasiado larga.' })
  password!: string;
}

export class UsuarioDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nombres!: string;
  @ApiProperty() apellidos!: string;
  @ApiProperty() correo!: string;
}

export class EmpresaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nombreComercial!: string;
}

export class SesionDto {
  @ApiProperty({ type: UsuarioDto }) usuario!: UsuarioDto;
  @ApiProperty({ type: EmpresaDto }) empresa!: EmpresaDto;
  @ApiProperty({ description: 'Segundos hasta expirar si la persona no actúa.' })
  expiraEnSegundos!: number;
  @ApiProperty({ description: 'El límite es la duración máxima, no la inactividad.' })
  limitadaPorDuracionMaxima!: boolean;
}
