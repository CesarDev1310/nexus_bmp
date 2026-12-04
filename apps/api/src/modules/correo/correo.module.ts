import { Global, Module } from '@nestjs/common';
import { EmpresasModule } from '../empresas';
import { CorreoService } from './application/correo.service';
import { ProveedorCorreo, RepositorioCorreo } from './application/puertos';
import { ProveedorSmtp } from './infrastructure/proveedor.smtp';
import { RepositorioCorreoKysely } from './infrastructure/repositorio-correo.kysely';

@Global()
@Module({
  imports: [EmpresasModule],
  providers: [
    CorreoService,
    { provide: RepositorioCorreo, useClass: RepositorioCorreoKysely },
    { provide: ProveedorCorreo, useClass: ProveedorSmtp },
  ],
  exports: [CorreoService],
})
export class CorreoModule {}
