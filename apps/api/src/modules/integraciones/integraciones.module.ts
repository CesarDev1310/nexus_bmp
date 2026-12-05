import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { CorreoModule } from '../correo';
import { EmpresasModule } from '../empresas';
import { IdentidadModule } from '../identidad';
import { InventarioModule } from '../inventario';
import { SolicitudesModule } from '../solicitudes';
import { TareasModule } from '../tareas';
import { BitacoraService } from './application/bitacora.service';
import { CredencialesService } from './application/credenciales.service';
import { OficinaService } from './application/oficina.service';
import { ProveedoresOficina } from './application/proveedor-oficina';
import { RepositorioOficina } from './application/repositorio-oficina';
import { SincronizacionService } from './application/sincronizacion.service';
import { OficinaController } from './infrastructure/oficina.controller';
import { ProveedoresOficinaHttp } from './infrastructure/proveedores.oficina';
import { RepositorioOficinaKysely } from './infrastructure/repositorio-oficina.kysely';
import { RepositorioIntegraciones } from './application/repositorio';
import { TransporteWebhook } from './application/transporte';
import { WebhooksService } from './application/webhooks.service';
import { AnotarLlamada, CredencialGuard } from './infrastructure/credencial.guard';
import { IntegracionesController } from './infrastructure/integraciones.controller';
import { PublicoController } from './infrastructure/publico.controller';
import { RepositorioIntegracionesKysely } from './infrastructure/repositorio.kysely';
import { TransporteHttps } from './infrastructure/transporte.https';

@Module({
  imports: [
    EmpresasModule,
    CorreoModule,
    IdentidadModule,
    AccesosModule,
    SolicitudesModule,
    InventarioModule,
    TareasModule,
  ],
  controllers: [IntegracionesController, OficinaController, PublicoController],
  providers: [
    BitacoraService,
    CredencialesService,
    WebhooksService,
    OficinaService,
    SincronizacionService,
    { provide: RepositorioOficina, useClass: RepositorioOficinaKysely },
    { provide: ProveedoresOficina, useClass: ProveedoresOficinaHttp },
    CredencialGuard,
    AnotarLlamada,
    { provide: RepositorioIntegraciones, useClass: RepositorioIntegracionesKysely },
    { provide: TransporteWebhook, useClass: TransporteHttps },
  ],
})
export class IntegracionesModule {}
