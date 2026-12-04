import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { DirectorioService } from './application/directorio.service';
import { EstructuraService } from './application/estructura.service';
import { ProcesosDeOrganizacion } from './application/procesos';
import { RepositorioOrganizacion } from './application/repositorio-organizacion';
import { UsuariosService } from './application/usuarios.service';
import { EstructuraController } from './infrastructure/estructura.controller';
import { RepositorioOrganizacionKysely } from './infrastructure/repositorio-organizacion.kysely';
import { UsuariosController } from './infrastructure/usuarios.controller';

@Module({
  imports: [EmpresasModule, AccesosModule],
  controllers: [EstructuraController, UsuariosController],
  providers: [
    DirectorioService,
    EstructuraService,
    UsuariosService,
    ProcesosDeOrganizacion,
    { provide: RepositorioOrganizacion, useClass: RepositorioOrganizacionKysely },
  ],
  exports: [DirectorioService, EstructuraService, UsuariosService, ProcesosDeOrganizacion],
})
export class OrganizacionModule {}
