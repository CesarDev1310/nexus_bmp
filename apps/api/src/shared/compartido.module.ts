import { Global, Module } from '@nestjs/common';
import { Almacen } from './almacen';
import { AlmacenS3 } from './almacen.s3';
import { Antivirus, crearAntivirus } from './antivirus';
import { TenantDb } from './base-de-datos';
import { cargarConfiguracion, CONFIGURACION } from './configuracion';
import { EventosDeNegocio } from './eventos-negocio';
import { DetectoresDeAnomalias, FuentesIA } from './ia';
import { Registro, SalidaEstandar, SalidaRegistro } from './registro';
import { Reloj, RelojSistema } from './reloj';
import { EnvSecretsProvider, SecretsProvider } from './secretos';
import { Planificador } from './tareas';

@Global()
@Module({
  providers: [
    { provide: SecretsProvider, useFactory: () => new EnvSecretsProvider() },
    { provide: CONFIGURACION, useFactory: cargarConfiguracion, inject: [SecretsProvider] },
    { provide: Reloj, useClass: RelojSistema },
    { provide: SalidaRegistro, useClass: SalidaEstandar },
    { provide: Almacen, useClass: AlmacenS3 },
    { provide: Antivirus, useFactory: crearAntivirus, inject: [CONFIGURACION] },
    Registro,
    Planificador,
    TenantDb,
    EventosDeNegocio,
    FuentesIA,
    DetectoresDeAnomalias,
  ],
  exports: [
    SecretsProvider,
    CONFIGURACION,
    Reloj,
    SalidaRegistro,
    Almacen,
    Antivirus,
    Registro,
    Planificador,
    TenantDb,
    EventosDeNegocio,
    FuentesIA,
    DetectoresDeAnomalias,
  ],
})
export class CompartidoModule {}
