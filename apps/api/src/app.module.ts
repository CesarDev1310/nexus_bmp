import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { ValidationError } from 'class-validator';
import { FiltroErrores } from './http/filtro-errores';
import { ProteccionGuard } from './http/proteccion.guard';
import { AccesosModule } from './modules/accesos';
import { AsistenteModule } from './modules/asistente';
import { AdministracionModule } from './modules/administracion';
import { AuditoriaModule } from './modules/auditoria';
import { AutomatizacionesModule } from './modules/automatizaciones';
import { CorreoModule } from './modules/correo';
import { ComprasModule } from './modules/compras';
import { DocumentosModule } from './modules/documentos';
import { EmpresasModule } from './modules/empresas';
import { GastosModule } from './modules/gastos';
import { ExportacionesModule } from './modules/exportaciones';
import { IdentidadModule } from './modules/identidad';
import { IntegracionesModule } from './modules/integraciones';
import { InventarioModule } from './modules/inventario';
import { AnaliticaModule } from './modules/analitica';
import { NotificacionesModule } from './modules/notificaciones';
import { OperacionModule } from './modules/operacion';
import { OrganizacionModule } from './modules/organizacion';
import { SolicitudesModule } from './modules/solicitudes';
import { TareasModule } from './modules/tareas';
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
    ExportacionesModule,
    DocumentosModule,
    SolicitudesModule,
    InventarioModule,
    ComprasModule,
    GastosModule,
    TareasModule,
    AutomatizacionesModule,
    IntegracionesModule,
    AnaliticaModule,
    AsistenteModule,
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
