import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { ValidationError } from 'class-validator';
import { FiltroErrores } from './http/filtro-errores';
import { ProteccionGuard } from './http/proteccion.guard';
import { AuditoriaModule } from './modules/auditoria';
import { EmpresasModule } from './modules/empresas';
import { IdentidadModule } from './modules/identidad';
import { NotificacionesModule } from './modules/notificaciones';
import { CompartidoModule } from './shared/compartido.module';
import { ErrorValidacion } from './shared/errores';

function errorDeValidacion(errores: ValidationError[]): ErrorValidacion {
  const primero = errores[0];
  const restricciones = primero?.constraints ?? {};
  const mensaje = restricciones.whitelistValidation
    ? 'Campo no admitido.'
    : (Object.values(restricciones)[0] ?? 'Dato inválido.');
  return new ErrorValidacion(mensaje, primero?.property ?? null);
}

@Module({
  imports: [
    CompartidoModule,
    AuditoriaModule,
    EmpresasModule,
    IdentidadModule,
    NotificacionesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ProteccionGuard },
    { provide: APP_FILTER, useClass: FiltroErrores },
    {
      provide: APP_PIPE,
      useFactory: () =>
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
          exceptionFactory: errorDeValidacion,
        }),
    },
  ],
})
export class AppModule {}
