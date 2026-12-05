/** HU-035: avisa a los responsables antes de que un documento venza y cuando vence. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { diaEn, inicioDelDia, sumarDias } from '../../../shared/fechas';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { RepositorioEmpresas } from '../../empresas';
import { NotificacionesService, type Pendiente, RecordatoriosService } from '../../notificaciones';
import { type AvisoDeVencimiento, avisoPendiente, type Documento } from '../domain/documento';
import { RepositorioDocumentos } from './repositorio';

@Injectable()
export class VencimientosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioDocumentos,
    private readonly empresas: RepositorioEmpresas,
    private readonly notificaciones: NotificacionesService,
    private readonly planificador: Planificador,
    private readonly recordatorios: RecordatoriosService,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({
      nombre: 'vencimiento-documentos',
      ejecutar: () => this.revisar(),
    });
    // HU-065: se insiste mientras nadie renueve la fecha.
    this.recordatorios.registrar('documento_por_vencer', (trx, empresaId) =>
      this.pendientes(trx, empresaId),
    );
  }

  private async pendientes(trx: Transaccion, empresaId: string): Promise<Pendiente[]> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa?.modulos.includes('documentos')) return [];
    return (await this.repositorio.avisados(trx)).map((documento) => {
      const venceEl = documento.venceEl as string;
      const dia = sumarDias(venceEl, -documento.anticipacionDias);
      return {
        clave: `${documento.id}:${venceEl}`,
        desde: inicioDelDia(dia, empresa.zonaHoraria),
        aviso: this.contenido(documento, documento.avisadoVencido),
      };
    });
  }

  /** Una empresa suspendida o sin el módulo no recibe avisos. */
  async revisar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id } of activas) {
      await this.db.enEmpresa(id, (trx) => this.avisar(trx, id));
    }
  }

  private async avisar(trx: Transaccion, empresaId: string): Promise<void> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa?.modulos.includes('documentos')) return;
    const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
    for (const documento of await this.repositorio.conVencimientoPendiente(trx, hoy)) {
      const aviso = avisoPendiente(documento, hoy, sumarDias(hoy, documento.anticipacionDias));
      if (!aviso) continue;
      await this.notificar(trx, empresaId, documento, aviso);
      await this.repositorio.marcarAvisado(trx, documento.id, aviso);
    }
  }

  private notificar(
    trx: Transaccion,
    empresaId: string,
    documento: Documento,
    aviso: AvisoDeVencimiento,
  ): Promise<void> {
    const venceEl = documento.venceEl as string;
    return this.notificaciones.notificar(trx, {
      ...this.contenido(documento, aviso === 'vencido'),
      empresaId,
      tipo: 'documento_por_vencer',
      claveEvento: `documento:${documento.id}:${venceEl}:${aviso}:${documento.version}`,
    });
  }

  private contenido(documento: Documento, vencido: boolean): Pendiente['aviso'] {
    // El nombre de un documento sensible no viaja en el aviso.
    const nombre = documento.sensible
      ? 'Un documento sensible'
      : `El documento "${documento.nombre}"`;
    const venceEl = documento.venceEl as string;
    return {
      destinatarios: documento.responsables,
      titulo: `${nombre} ${vencido ? 'venció' : 'vence'} el ${venceEl}`,
      asunto: vencido ? 'Documento vencido' : 'Documento por vencer',
      enlace: '/documentos',
      correo: {
        codigo: venceEl,
        tipoSolicitud: 'Documento',
        estado: vencido ? 'Vencido' : 'Por vencer',
      },
    };
  }
}
