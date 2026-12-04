import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Recortar, Texto } from '../../../shared/dto';

/** La contraseña no se recorta: los espacios forman parte de ella. */
function Password(mensaje = 'Ingrese su contraseña.') {
  return (destino: object, propiedad: string) => {
    ApiProperty({ maxLength: 128 })(destino, propiedad);
    IsString({ message: mensaje })(destino, propiedad);
    IsNotEmpty({ message: mensaje })(destino, propiedad);
    MaxLength(128, { message: 'Use como máximo 128 caracteres.' })(destino, propiedad);
  };
}

function Correo() {
  return (destino: object, propiedad: string) => {
    ApiProperty({ maxLength: 254 })(destino, propiedad);
    Recortar()(destino, propiedad);
    IsString({ message: 'Ingrese su correo.' })(destino, propiedad);
    IsNotEmpty({ message: 'Ingrese su correo.' })(destino, propiedad);
    MaxLength(254, { message: 'El correo es demasiado largo.' })(destino, propiedad);
  };
}

export class CredencialesDto {
  @Correo()
  correo!: string;

  @Password()
  password!: string;
}

export class SegundoFactorDto {
  @Texto(100, { description: 'Entregado por el ingreso.' })
  desafio!: string;

  @Texto(20, { description: 'Código TOTP de 6 dígitos o código de recuperación.' })
  codigo!: string;
}

export class RecuperarDto {
  @Correo()
  correo!: string;
}

export class EnlaceDto {
  @Texto(100)
  token!: string;

  @Password()
  password!: string;
}

export class CambioContrasenaDto {
  @Password('Ingrese su contraseña actual.')
  actual!: string;

  @Password('Ingrese la contraseña nueva.')
  nueva!: string;
}

export class CodigoDto {
  @Texto(20)
  codigo!: string;
}

export class MotivoDto {
  @Texto(500)
  motivo!: string;
}

export class SuperadminDto {
  @Correo()
  @IsEmail({}, { message: 'Ingrese un correo válido.' })
  correo!: string;

  @Texto()
  nombres!: string;

  @Texto()
  apellidos!: string;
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
  @ApiProperty({ type: EmpresaDto, nullable: true, description: 'Nulo en la plataforma.' })
  empresa!: EmpresaDto | null;
  @ApiProperty({ description: 'Segundos hasta expirar si la persona no actúa.' })
  expiraEnSegundos!: number;
  @ApiProperty({ description: 'El límite es la duración máxima, no la inactividad.' })
  limitadaPorDuracionMaxima!: boolean;
  @ApiProperty() esPlataforma!: boolean;
  @ApiProperty({ description: 'Debe configurar el segundo factor antes de continuar.' })
  mfaPendiente!: boolean;
}

export class DesafioDto {
  @ApiProperty({ enum: [true] }) mfaRequerido!: true;
  @ApiProperty() desafio!: string;
}

export class ConfiguracionMfaDto {
  @ApiProperty() secreto!: string;
  @ApiProperty() uri!: string;
  @ApiProperty() qr!: string;
}

export class CodigosDto {
  @ApiProperty({ type: [String] }) codigos!: string[];
}

export class SuperadministradorDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() correo!: string;
  @ApiProperty() nombres!: string;
  @ApiProperty() apellidos!: string;
  @ApiProperty() estado!: string;
  @ApiProperty() mfaActivo!: boolean;
}
