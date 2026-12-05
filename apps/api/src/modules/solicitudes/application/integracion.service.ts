import { Injectable, type OnModuleInit } from '@nestjs/common';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { Planificador } from '../../../shared/tareas';
import { DocumentosService } from '../../documentos';
import { ProcesosDeEmpresa } from '../../empresas';
import { RecordatoriosService } from '../../notificaciones';
import { MonitorService } from '../../operacion';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import { editable } from '../domain/solicitud';
import { AdjuntosService } from './adjuntos.service';
import { EtapasService } from './etapas.service';
import { PermisosSolicitudService } from './permisos.service';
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
    private readonly planificador: Planificador,
    private readonly monitor: MonitorService,
    private readonly documentos: DocumentosService,
    private readonly permisos: PermisosSolicitudService,
    private readonly recordatorios: RecordatoriosService,
  ) {}

  onModuleInit(): void {
    this.organizacion.alExportarDatos(async (trx, usuarioId) => ({
      titulo: 'Solicitudes y comentarios',
      filas: [
        ['Código', 'Asunto', 'Qué es', 'Texto escrito', 'Fecha'],
        ...(await this.repositorio.escritoPor(trx, usuarioId)).map((f) => [
          f.codigo,
          f.asunto,
          f.tipo,
          f.texto || null,
          f.fecha.toISOString(),
        ]),
      ],
    }));
    // HU-063: un documento asociado a una solicitud exige poder verla.
    this.documentos.registrarEntidad('solicitud', async (trx, acceso, id) => {
      try {
        const { solicitud, instantanea } = await this.permisos.cargar(trx, acceso, id);
        // Quien solo conserva lo que vio al decidir no accede a documentos posteriores (D-24).
        if (instantanea) return null;
        // Un borrador todavía no tiene área propia: cuenta la de su autor.
        const autor = solicitud.solicitanteId;
        const areaId =
          solicitud.areaId ??
          (await this.directorio.integrantes(trx, [autor])).get(autor)?.areaId ??
          null;
        return { areaId, editable: editable(solicitud.estado) };
      } catch (error) {
        if (error instanceof RecursoNoEncontrado) return null;
        throw error;
      }
    });
    this.empresas.alContarAbiertos('solicitudes', (trx) => this.repositorio.contarAbiertas(trx));
    this.empresas.alComprobarImportes((trx) => this.repositorio.hayImportes(trx));
    this.empresas.alReanudar((trx, pausadaDesde, ahora) =>
      this.plazos.reanudar(trx, pausadaDesde, ahora),
    );
    this.empresas.alCambiarCalendario((trx, anterior, nuevo) =>
      this.plazos.recalcular(trx, anterior, nuevo),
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
    this.recordatorios.registrar('por_aprobar', (trx) => this.plazos.pendientes(trx, false));
    this.recordatorios.registrar('vencida', (trx) => this.plazos.pendientes(trx, true));
    this.monitor.registrarCola('antimalware', () => this.adjuntos.resumenCola());
  }
}
