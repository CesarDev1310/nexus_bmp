import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Planificador } from '../../../shared/tareas';
import { ProcesosDeEmpresa } from '../../empresas';
import { MonitorService } from '../../operacion';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import { AdjuntosService } from './adjuntos.service';
import { EtapasService } from './etapas.service';
import { ExportacionesService } from './exportaciones.service';
import { PlazosService } from './plazos.service';
import { RepositorioSolicitudes } from './repositorios';

/**
 * Lo que las solicitudes aportan a la empresa y al organigrama, y sus trabajos en segundo
 * plano. Las reacciones corren en la transacción del cambio que las origina.
 */
@Injectable()
export class IntegracionService implements OnModuleInit {
  constructor(
    private readonly repositorio: RepositorioSolicitudes,
    private readonly empresas: ProcesosDeEmpresa,
    private readonly organizacion: ProcesosDeOrganizacion,
    private readonly directorio: DirectorioService,
    private readonly etapas: EtapasService,
    private readonly adjuntos: AdjuntosService,
    private readonly plazos: PlazosService,
    private readonly exportaciones: ExportacionesService,
    private readonly planificador: Planificador,
    private readonly monitor: MonitorService,
  ) {}

  onModuleInit(): void {
    this.empresas.alContarAbiertos('solicitudes', (trx) => this.repositorio.contarAbiertas(trx));
    this.empresas.alComprobarImportes((trx) => this.repositorio.hayImportes(trx));
    this.empresas.alReanudar((trx, pausadaDesde, ahora) =>
      this.repositorio.desplazarPlazos(trx, pausadaDesde, ahora),
    );
    this.empresas.alCambiarRespaldo((trx) => this.etapas.reevaluar(trx));

    this.organizacion.alContarAbiertosDeArea(async (trx, areaId) => {
      const integrantes = [...(await this.directorio.integrantes(trx))]
        .filter(([, persona]) => persona.areaId === areaId)
        .map(([id]) => id);
      return this.repositorio.contarAbiertas(trx, { id: areaId, integrantes });
    });
    this.organizacion.alCambiarJefe((trx) => this.etapas.reevaluar(trx));
    this.organizacion.alCambiarUsuario((trx) => this.etapas.reevaluar(trx));

    this.planificador.registrar({
      nombre: 'antimalware',
      ejecutar: () => this.adjuntos.analizarPendientes(),
    });
    this.planificador.registrar({ nombre: 'plazos', ejecutar: () => this.plazos.revisar() });
    this.planificador.registrar({
      nombre: 'exportaciones',
      ejecutar: () => this.exportaciones.procesarPendientes(),
    });
    this.monitor.registrarCola('antimalware', () => this.adjuntos.resumenCola());
    this.monitor.registrarCola('exportaciones', () => this.exportaciones.resumenCola());
  }
}
