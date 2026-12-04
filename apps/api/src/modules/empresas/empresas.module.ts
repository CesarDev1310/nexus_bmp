import { Module } from '@nestjs/common';
import { RepositorioEmpresas } from './application/repositorio-empresas';
import { RepositorioEmpresasKysely } from './infrastructure/repositorio-empresas.kysely';

@Module({
  providers: [{ provide: RepositorioEmpresas, useClass: RepositorioEmpresasKysely }],
  exports: [RepositorioEmpresas],
})
export class EmpresasModule {}
