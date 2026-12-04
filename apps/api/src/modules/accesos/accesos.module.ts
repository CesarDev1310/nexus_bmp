import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EmpresasModule } from '../empresas';
import { IdentidadModule } from '../identidad';
import { AccesosService } from './application/accesos.service';
import { RepositorioAccesos } from './application/repositorio-accesos';
import { RolesService } from './application/roles.service';
import { AccesoGuard } from './infrastructure/acceso';
import { AccesosController } from './infrastructure/accesos.controller';
import { RepositorioAccesosKysely } from './infrastructure/repositorio-accesos.kysely';

// Importar IdentidadModule garantiza que su guard de sesión se ejecute antes que el de acceso.
@Module({
  imports: [EmpresasModule, IdentidadModule],
  controllers: [AccesosController],
  providers: [
    AccesosService,
    RolesService,
    { provide: RepositorioAccesos, useClass: RepositorioAccesosKysely },
    { provide: APP_GUARD, useClass: AccesoGuard },
  ],
  exports: [AccesosService],
})
export class AccesosModule {}
