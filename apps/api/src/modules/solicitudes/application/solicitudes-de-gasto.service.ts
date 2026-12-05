/** Lo que el módulo de gastos puede pedir sobre las solicitudes de gasto (HU-062). */
import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { ConflictoVersion, RecursoNoEncontrado } from '../../../shared/errores';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { AvisosService } from './avisos.service';
import { PermisosSolicitudService } from './permisos.service';
import { RepositorioSolicitudes } from './repositorios';
import { estadoNoPermite } from './solicitudes.service';

@Injectable()
export class SolicitudesDeGastoService {
  constructor(
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly permisos: PermisosSolicitudService,
    private readonly avisos: AvisosService,
  ) {}

  /** Quien la ve como solicitud, aunque sea solo por tener que decidirla. */
  async ve(trx: Transaccion, acceso: ContextoAcceso, id: string): Promise<boolean> {
    try {
      const permitido = await this.permisos.cargar(trx, acceso, id);
      return !permitido.instantanea;
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return false;
      throw error;
    }
  }

  /**
   * HU-062 CA2: lo aprobado se anula con motivo. Quién puede hacerlo lo decide el módulo de
   * gastos; las decisiones y el historial no se tocan.
   */
  async anularAprobada(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string,
  ): Promise<void> {
    const solicitud = await this.repositorio.buscar(trx, id, true);
    if (!solicitud) throw new RecursoNoEncontrado('solicitud', id);
    if (solicitud.estado !== 'Aprobada') throw estadoNoPermite(solicitud.estado);
    if (solicitud.version !== version) throw new ConflictoVersion();
    const ahora = this.reloj.ahora();
    const anulada = await this.repositorio.actualizar(
      trx,
      solicitud,
      { estado: 'Cancelada' },
      ahora,
    );
    await this.repositorio.anotar(trx, acceso.empresaId, id, {
      tipo: 'anulacion',
      usuarioId: acceso.usuarioId,
      fecha: ahora,
      ronda: solicitud.ronda,
      etapa: null,
      comentario: motivo,
      detalle: {},
    });
    await this.avisos.avisar(
      trx,
      acceso.empresaId,
      anulada,
      'anulada',
      [anulada.solicitanteId],
      `anulada:${id}`,
    );
  }
}
