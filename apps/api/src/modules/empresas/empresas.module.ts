import { Module } from '@nestjs/common';
import { ProcesosDeEmpresa } from './application/procesos';
import { RepositorioEmpresas } from './application/repositorio-empresas';
import { RepositorioEmpresasKysely } from './infrastructure/repositorio-empresas.kysely';

@Module({
  providers: [
    ProcesosDeEmpresa,
    { provide: RepositorioEmpresas, useClass: RepositorioEmpresasKysely },
  ],
  exports: [ProcesosDeEmpresa, RepositorioEmpresas],
})
export class EmpresasModule {}
