/** Lo que el módulo de gastos puede pedir sobre las solicitudes de gasto (HU-062). */
import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { ConflictoVersion, RecursoNoEncontrado } from '../../../shared/errores';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import type { Valores } from '../domain/campos';
import type { EstadoSolicitud, Solicitud } from '../domain/solicitud';
import { AvisosService } from './avisos.service';
import { PermisosSolicitudService } from './permisos.service';
import { RepositorioSolicitudes, RepositorioTipos } from './repositorios';
import { estadoNoPermite, SolicitudesService } from './solicitudes.service';

/** Un gasto o una rendición, como lo necesita el módulo de gastos. */
export interface SolicitudDeGasto {
  id: string;
  codigo: string | null;
  asunto: string;
  estado: EstadoSolicitud;
  solicitanteId: string;
  valores: Valores;
}

@Injectable()
export class SolicitudesDeGastoService {
  constructor(
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly permisos: PermisosSolicitudService,
    private readonly avisos: AvisosService,
    private readonly tipos: RepositorioTipos,
    private readonly solicitudes: SolicitudesService,
  ) {}

  /** Null si no existe o no es de ese sistema. `bloquear` serializa los cambios. */
  async buscar(
    trx: Transaccion,
    sistema: 'gasto' | 'rendicion',
    id: string,
    bloquear = false,
  ): Promise<SolicitudDeGasto | null> {
    const solicitud = await this.repositorio.buscar(trx, id, bloquear);
    if (!solicitud) return null;
    const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
    return tipo?.sistema === sistema ? this.vista(solicitud) : null;
  }

  buscarRendicion(trx: Transaccion, id: string): Promise<SolicitudDeGasto | null> {
    return this.buscar(trx, 'rendicion', id);
  }

  /** HU-032 CA1: comprueba que un gasto está completo y con su comprobante. */
  async revisar(trx: Transaccion, empresaId: string, id: string) {
    const solicitud = await this.repositorio.buscar(trx, id, true);
    if (!solicitud) throw new RecursoNoEncontrado('gasto', id);
    return (await this.solicitudes.revisarGasto(trx, empresaId, solicitud)).completo;
  }

  /** HU-032 CA4 y CA6. */
  acompanar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    estado: 'Borrador' | 'En revisión' | 'Observada' | 'Aprobada',
  ): Promise<void> {
    return this.solicitudes.acompanar(trx, empresaId, id, estado);
  }

  /** HU-032 CA5: la rendición aprobada vale menos cuando se anula uno de sus gastos. */
  async ajustarImporte(
    trx: Transaccion,
    empresaId: string,
    rendicionId: string,
    importe: string,
    actorId: string,
    comentario: string,
  ): Promise<void> {
    const rendicion = await this.repositorio.buscar(trx, rendicionId, true);
    if (!rendicion) throw new Error('rendición inexistente');
    const ahora = this.reloj.ahora();
    await this.repositorio.actualizar(trx, rendicion, { importe }, ahora);
    await this.repositorio.anotar(trx, empresaId, rendicionId, {
      tipo: 'anulacion',
      usuarioId: actorId,
      fecha: ahora,
      ronda: rendicion.ronda,
      etapa: null,
      comentario,
      detalle: {},
    });
  }

  private vista(s: Solicitud): SolicitudDeGasto {
    const { id, codigo, asunto, estado, solicitanteId, valores } = s;
    return { id, codigo, asunto, estado, solicitanteId, valores };
  }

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
