import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EmpresasModule } from '../empresas';
import { AutenticacionService } from './application/autenticacion.service';
import { Avisos } from './application/avisos';
import { ContrasenaService } from './application/contrasena.service';
import { CuentasService } from './application/cuentas.service';
import { Intentos } from './application/intentos.service';
import { MfaService } from './application/mfa.service';
import { Contrasenas, RepositorioIdentidad } from './application/puertos';
import { SuperadminService } from './application/superadmin.service';
import { AuthController } from './infrastructure/auth.controller';
import { ContrasenasArgon2 } from './infrastructure/contrasenas.argon2';
import { RepositorioIdentidadKysely } from './infrastructure/repositorio-identidad.kysely';
import { SesionGuard } from './infrastructure/sesion.guard';
import { SuperadminController } from './infrastructure/superadmin.controller';

@Global()
@Module({
  imports: [EmpresasModule],
  controllers: [AuthController, SuperadminController],
  providers: [
    AutenticacionService,
    Avisos,
    ContrasenaService,
    CuentasService,
    Intentos,
    MfaService,
    SuperadminService,
    { provide: RepositorioIdentidad, useClass: RepositorioIdentidadKysely },
    { provide: Contrasenas, useClass: ContrasenasArgon2 },
    { provide: APP_GUARD, useClass: SesionGuard },
  ],
  exports: [CuentasService, SuperadminService, Intentos],
})
export class IdentidadModule {}
