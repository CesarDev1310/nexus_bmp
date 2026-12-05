import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { MonitorService } from './application/monitor.service';
import { RepositorioAlertas } from './application/repositorio-alertas';
import { MetricasController } from './infrastructure/metricas.controller';
import { PeticionesMiddleware } from './infrastructure/peticiones.middleware';
import { RepositorioAlertasKysely } from './infrastructure/repositorio-alertas.kysely';
import { SaludController } from './infrastructure/salud.controller';

@Global()
@Module({
  controllers: [SaludController, MetricasController],
  providers: [MonitorService, { provide: RepositorioAlertas, useClass: RepositorioAlertasKysely }],
  exports: [MonitorService],
})
export class OperacionModule implements NestModule {
  configure(consumidor: MiddlewareConsumer): void {
    consumidor.apply(PeticionesMiddleware).forRoutes('{*ruta}');
  }
}
