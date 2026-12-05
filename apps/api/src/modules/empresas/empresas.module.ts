import { Module } from '@nestjs/common';
import { ConsumoDeEmpresa } from './application/consumo';
import { ProcesosDeEmpresa } from './application/procesos';
import { RepositorioEmpresas } from './application/repositorio-empresas';
import { RepositorioEmpresasKysely } from './infrastructure/repositorio-empresas.kysely';

@Module({
  providers: [
    ConsumoDeEmpresa,
    ProcesosDeEmpresa,
    { provide: RepositorioEmpresas, useClass: RepositorioEmpresasKysely },
  ],
  exports: [ConsumoDeEmpresa, ProcesosDeEmpresa, RepositorioEmpresas],
})
export class EmpresasModule {}
