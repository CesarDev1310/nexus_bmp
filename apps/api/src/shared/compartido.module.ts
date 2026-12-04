import { Global, Module } from '@nestjs/common';
import { TenantDb } from './base-de-datos';
import { cargarConfiguracion, CONFIGURACION } from './configuracion';
import { Reloj, RelojSistema } from './reloj';
import { EnvSecretsProvider, SecretsProvider } from './secretos';

@Global()
@Module({
  providers: [
    { provide: SecretsProvider, useFactory: () => new EnvSecretsProvider() },
    { provide: CONFIGURACION, useFactory: cargarConfiguracion, inject: [SecretsProvider] },
    { provide: Reloj, useClass: RelojSistema },
    TenantDb,
  ],
  exports: [SecretsProvider, CONFIGURACION, Reloj, TenantDb],
})
export class CompartidoModule {}
