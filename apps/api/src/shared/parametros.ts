import { Param, ParseUUIDPipe } from '@nestjs/common';
import { RecursoNoEncontrado } from './errores';

/** Identificador de la ruta. Uno mal formado se trata igual que uno inexistente (D-09). */
export const IdRuta = (entidad: string, nombre = 'id') =>
  Param(nombre, new ParseUUIDPipe({ exceptionFactory: () => new RecursoNoEncontrado(entidad) }));
