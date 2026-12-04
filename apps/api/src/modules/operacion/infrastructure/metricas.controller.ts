import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, Inject } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { NoAutenticado } from '../../../shared/errores';
import { Publico } from '../../identidad';
import { MonitorService, type ResumenMetricas } from '../application/monitor.service';

/** Lectura para el recolector de métricas, con su propio token. */
@ApiTags('operacion')
@Controller('operacion')
export class MetricasController {
  constructor(
    private readonly monitor: MonitorService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  @Publico()
  @Get('metricas')
  @ApiHeader({ name: 'authorization', description: 'Bearer METRICS_TOKEN' })
  metricas(@Headers('authorization') autorizacion = ''): Promise<ResumenMetricas> {
    const recibido = Buffer.from(autorizacion);
    const esperado = Buffer.from(`Bearer ${this.configuracion.tokenMetricas}`);
    if (recibido.length !== esperado.length || !timingSafeEqual(recibido, esperado)) {
      throw new NoAutenticado('TOKEN_INVALIDO', 'Token de métricas inválido.');
    }
    return this.monitor.resumen();
  }
}
