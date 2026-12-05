import { Global, Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../../shared/configuracion';
import { EmpresasModule } from '../empresas';
import { CorreoService } from './application/correo.service';
import { ProveedorCorreo, ProveedorSms, RepositorioCorreo } from './application/puertos';
import { SinSms, SmsSimulado } from './infrastructure/proveedor.sms';
import { ProveedorSmtp } from './infrastructure/proveedor.smtp';
import { RepositorioCorreoKysely } from './infrastructure/repositorio-correo.kysely';

@Global()
@Module({
  imports: [EmpresasModule],
  providers: [
    CorreoService,
    { provide: RepositorioCorreo, useClass: RepositorioCorreoKysely },
    { provide: ProveedorCorreo, useClass: ProveedorSmtp },
    {
      provide: ProveedorSms,
      useFactory: (configuracion: Configuracion, correo: ProveedorCorreo) =>
        configuracion.sms === 'simulado' ? new SmsSimulado(correo) : new SinSms(),
      inject: [CONFIGURACION, ProveedorCorreo],
    },
  ],
  exports: [CorreoService, ProveedorSms],
})
export class CorreoModule {}
