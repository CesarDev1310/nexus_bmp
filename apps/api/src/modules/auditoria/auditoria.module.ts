import { Global, Module } from '@nestjs/common';
import { AuditoriaService } from './application/auditoria.service';
import { RepositorioAuditoria } from './application/repositorio-auditoria';
import { RepositorioAuditoriaKysely } from './infrastructure/repositorio-auditoria.kysely';

@Global()
@Module({
  providers: [
    AuditoriaService,
    { provide: RepositorioAuditoria, useClass: RepositorioAuditoriaKysely },
  ],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
