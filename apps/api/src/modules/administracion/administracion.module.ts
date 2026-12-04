import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { OrganizacionModule } from '../organizacion';
import { ParametrosService } from './application/parametros.service';
import { PlataformaService } from './application/plataforma.service';
import { EmpresaController } from './infrastructure/empresa.controller';
import { PlataformaEmpresasController } from './infrastructure/plataforma.controller';

@Module({
  imports: [EmpresasModule, AccesosModule, OrganizacionModule],
  controllers: [PlataformaEmpresasController, EmpresaController],
  providers: [PlataformaService, ParametrosService],
})
export class AdministracionModule {}
