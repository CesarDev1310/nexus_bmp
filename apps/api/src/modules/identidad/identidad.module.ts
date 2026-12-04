import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EmpresasModule } from '../empresas';
import { AutenticacionService } from './application/autenticacion.service';
import { Contrasenas, RepositorioIdentidad } from './application/puertos';
import { AuthController } from './infrastructure/auth.controller';
import { ContrasenasArgon2 } from './infrastructure/contrasenas.argon2';
import { RepositorioIdentidadKysely } from './infrastructure/repositorio-identidad.kysely';
import { SesionGuard } from './infrastructure/sesion.guard';

@Module({
  imports: [EmpresasModule],
  controllers: [AuthController],
  providers: [
    AutenticacionService,
    { provide: RepositorioIdentidad, useClass: RepositorioIdentidadKysely },
    { provide: Contrasenas, useClass: ContrasenasArgon2 },
    { provide: APP_GUARD, useClass: SesionGuard },
  ],
})
export class IdentidadModule {}
