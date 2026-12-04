/** HU-022: avisos de etapas vencidas. El vencimiento nunca decide (CA4). */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Reloj } from '../../../shared/reloj';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { AvisosService } from './avisos.service';
import { EtapasService } from './etapas.service';
import { RepositorioSolicitudes } from './repositorios';

@Injectable()
export class PlazosService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly etapas: EtapasService,
    private readonly avisos: AvisosService,
  ) {}

  /** Con la empresa suspendida los plazos están en pausa (D-20). */
  async revisar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id } of activas) {
      await this.db.enEmpresa(id, async (trx) => {
        await this.avisarVencidas(trx, id);
        // Quien faltaba puede haber llegado: se reintenta lo que quedó sin aprobador.
        await this.etapas.reevaluar(trx, true);
      });
    }
  }

  private async avisarVencidas(trx: Transaccion, empresaId: string): Promise<void> {
    const ahora = this.reloj.ahora();
    for (const vencida of await this.repositorio.etapasPorAvisar(trx, ahora)) {
      const solicitud = await this.repositorio.buscar(trx, vencida.solicitudId, true);
      const etapa = await this.repositorio.etapaActiva(trx, vencida.solicitudId);
      if (!solicitud || etapa?.id !== vencida.id || etapa.vencidaNotificadaEn) continue;

      const destinatarios = [...etapa.aprobadores];
      for (const aprobador of etapa.aprobadores) {
        const superior = await this.superiorDe(trx, aprobador);
        if (superior) destinatarios.push(superior);
      }
      await this.repositorio.actualizarEtapa(trx, etapa.id, { vencidaNotificadaEn: ahora });
      await this.avisos.avisar(
        trx,
        empresaId,
        solicitud,
        'vencida',
        destinatarios,
        `vencida:${etapa.id}`,
      );
    }
  }

  /** El jefe del área del aprobador o, si lo es él mismo, el siguiente hacia la raíz. */
  private async superiorDe(trx: Transaccion, usuarioId: string): Promise<string | null> {
    const persona = (await this.directorio.integrantes(trx, [usuarioId])).get(usuarioId);
    const jefes = await this.directorio.jefesDesde(trx, persona?.areaId ?? null);
    return jefes.find((jefe) => jefe !== null && jefe !== usuarioId) ?? null;
  }
}
