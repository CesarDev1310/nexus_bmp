import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { ValidationError } from 'class-validator';
import { FiltroErrores } from './http/filtro-errores';
import { ProteccionGuard } from './http/proteccion.guard';
import { AccesosModule } from './modules/accesos';
import { AdministracionModule } from './modules/administracion';
import { AuditoriaModule } from './modules/auditoria';
import { CorreoModule } from './modules/correo';
import { EmpresasModule } from './modules/empresas';
import { IdentidadModule } from './modules/identidad';
import { NotificacionesModule } from './modules/notificaciones';
import { OperacionModule } from './modules/operacion';
import { OrganizacionModule } from './modules/organizacion';
import { SolicitudesModule } from './modules/solicitudes';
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
    OperacionModule,
    AuditoriaModule,
    CorreoModule,
    EmpresasModule,
    IdentidadModule,
    AccesosModule,
    OrganizacionModule,
    AdministracionModule,
    NotificacionesModule,
    SolicitudesModule,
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
