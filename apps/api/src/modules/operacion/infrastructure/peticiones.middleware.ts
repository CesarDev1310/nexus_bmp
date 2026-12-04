import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { Peticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { MonitorService } from '../application/monitor.service';

/** Un registro y una medición por petición (HU-075 CA1 y CA2). */
@Injectable()
export class PeticionesMiddleware implements NestMiddleware {
  constructor(
    private readonly registro: Registro,
    private readonly monitor: MonitorService,
  ) {}

  use(peticion: Peticion, respuesta: Response, siguiente: NextFunction): void {
    const inicio = process.hrtime.bigint();
    respuesta.on('finish', () => {
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      // El patrón de la ruta y no la URL: la URL puede llevar tokens o texto de búsqueda.
      const patron = (peticion.route as { path?: unknown } | undefined)?.path;
      const ruta =
        typeof patron === 'string' && !patron.includes('*') ? patron : '(sin coincidencia)';
      if (!ruta.endsWith('/health')) this.monitor.anotar(duracionMs, respuesta.statusCode);
      this.registro.escribir(respuesta.statusCode >= 500 ? 'error' : 'info', 'peticion', {
        correlacionId: peticion.correlacionId,
        metodo: peticion.method,
        ruta,
        estado: respuesta.statusCode,
        duracionMs: Math.round(duracionMs),
        usuarioId: peticion.sesion?.usuarioId,
        empresaId: peticion.sesion?.empresaId,
      });
    });
    siguiente();
  }
}
