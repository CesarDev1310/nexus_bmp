import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { type Formato, type Pedido, TIPO_ARCHIVO } from '../application/exportaciones.service';

/** El archivo si salió de una vez; 202 con su identificador si se genera aparte. */
export function responderExportacion(
  pedido: Pedido,
  formato: Formato,
  nombre: string,
  respuesta: Response,
): StreamableFile | { exportacionId: string; filas: number } {
  if ('exportacionId' in pedido) {
    respuesta.status(202);
    return pedido;
  }
  return new StreamableFile(pedido.archivo, {
    type: TIPO_ARCHIVO[formato],
    disposition: `attachment; filename="${nombre}.${formato}"`,
  });
}
