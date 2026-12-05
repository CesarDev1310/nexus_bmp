import { Module } from '@nestjs/common';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { SolicitudesModule } from '../solicitudes';
import { TareasModule } from '../tareas';
import { EjecutorService } from './application/ejecutor.service';
import { ReglasService } from './application/reglas.service';
import { RepositorioAutomatizaciones } from './application/repositorio';
import { AutomatizacionesController } from './infrastructure/automatizaciones.controller';
import { RepositorioAutomatizacionesKysely } from './infrastructure/repositorio.kysely';

@Module({
  imports: [
    EmpresasModule,
    AccesosModule,
    OrganizacionModule,
    NotificacionesModule,
    SolicitudesModule,
    TareasModule,
  ],
  controllers: [AutomatizacionesController],
  providers: [
    EjecutorService,
    ReglasService,
    { provide: RepositorioAutomatizaciones, useClass: RepositorioAutomatizacionesKysely },
  ],
})
export class AutomatizacionesModule {}
