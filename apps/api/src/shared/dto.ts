import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Sección 2.2: nombres hasta 150 caracteres y comentarios hasta 2000. */
export const MAXIMO_NOMBRE = 150;
export const MAXIMO_COMENTARIO = 2000;

/** Recorta los extremos: un campo con solo espacios queda vacío (sección 2.2). */
export const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Texto obligatorio, recortado y con longitud máxima. */
export function Texto(maximo = MAXIMO_NOMBRE, opciones: { description?: string } = {}) {
  return applyDecorators(
    ApiProperty({ maxLength: maximo, ...opciones }),
    Recortar(),
    IsString({ message: 'Ingrese un texto.' }),
    IsNotEmpty({ message: 'Este campo es obligatorio.' }),
    MaxLength(maximo, { message: `Use como máximo ${maximo} caracteres.` }),
  );
}
