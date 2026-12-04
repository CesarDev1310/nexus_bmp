import { applyDecorators, type Type as Clase } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAXIMO_NOMBRE, Recortar } from './dto';

/** Sección 2.2: páginas de 20 elementos, máximo 100. */
export class ConsultaPaginada {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina: number = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  tamano: number = 20;

  @ApiPropertyOptional({ maxLength: MAXIMO_NOMBRE })
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(MAXIMO_NOMBRE)
  buscar?: string;
}

export interface Pagina<T> {
  elementos: T[];
  total: number;
  pagina: number;
  tamano: number;
}

export function desplazamiento(consulta: ConsultaPaginada): number {
  return (consulta.pagina - 1) * consulta.tamano;
}

export function pagina<T>(elementos: T[], total: number, consulta: ConsultaPaginada): Pagina<T> {
  return { elementos, total, pagina: consulta.pagina, tamano: consulta.tamano };
}

/** Patrón ILIKE que trata `%` y `_` como texto. */
export function patronBusqueda(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Describe en OpenAPI una respuesta paginada. */
export function RespuestaPaginada(elemento: Clase) {
  return applyDecorators(
    ApiExtraModels(elemento),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['elementos', 'total', 'pagina', 'tamano'],
        properties: {
          elementos: { type: 'array', items: { $ref: getSchemaPath(elemento) } },
          total: { type: 'integer' },
          pagina: { type: 'integer' },
          tamano: { type: 'integer' },
        },
      },
    }),
  );
}
