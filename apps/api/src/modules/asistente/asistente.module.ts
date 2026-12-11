import { Module } from '@nestjs/common';
import { CONFIGURACION } from '../../shared/configuracion';
import { AccesosModule } from '../accesos';
import { EmpresasModule } from '../empresas';
import { NotificacionesModule } from '../notificaciones';
import { OrganizacionModule } from '../organizacion';
import { AnomaliasService } from './application/anomalias.service';
import { AsistenteService } from './application/asistente.service';
import { InteraccionesService } from './application/interacciones.service';
import { ProveedorIA } from './application/proveedor-ia';
import { RepositorioIA } from './application/repositorio-ia';
import {
  AnomaliasController,
  AsistenteController,
  InteraccionesController,
} from './infrastructure/asistente.controller';
import { crearProveedorIA } from './infrastructure/proveedores';
import { RepositorioIAKysely } from './infrastructure/repositorio-ia.kysely';

/**
 * HU-044, HU-045 y HU-072. No importa ningún módulo operativo: lee solo lo que ellos registran en
 * `shared/ia`, y el verificador de límites lo impide (regla `asistente-solo-lectura`).
 */
@Module({
  imports: [AccesosModule, EmpresasModule, NotificacionesModule, OrganizacionModule],
  controllers: [AsistenteController, InteraccionesController, AnomaliasController],
  providers: [
    AsistenteService,
    InteraccionesService,
    AnomaliasService,
    { provide: RepositorioIA, useClass: RepositorioIAKysely },
    { provide: ProveedorIA, useFactory: crearProveedorIA, inject: [CONFIGURACION] },
  ],
})
export class AsistenteModule {}
