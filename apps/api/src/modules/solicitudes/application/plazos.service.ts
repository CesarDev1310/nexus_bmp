/** HU-022 y HU-078: avisos de etapas vencidas y cálculo de plazos. El vencimiento nunca decide. */
import { Injectable } from '@nestjs/common';
import { empresaDe, TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Reloj } from '../../../shared/reloj';
import { type Calendario, RepositorioEmpresas, sumarHabil, tiempoHabil } from '../../empresas';
import type { Pendiente } from '../../notificaciones';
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
        // HU-059: las delegaciones que empiezan alcanzan lo que ya estaba abierto.
        await this.etapas.repartirDelegadas(trx);
      });
    }
  }

  /** HU-065: las etapas que esperan decisión y, aparte, las que además ya vencieron. */
  async pendientes(trx: Transaccion, vencidas: boolean): Promise<Pendiente[]> {
    const pendientes: Pendiente[] = [];
    for (const etapa of await this.repositorio.etapasActivas(trx)) {
      const desde = vencidas ? etapa.vencidaNotificadaEn : etapa.inicio;
      const solicitud = desde ? await this.repositorio.buscar(trx, etapa.solicitudId) : null;
      if (!desde || solicitud?.estado !== 'En revisión') continue;
      const destinatarios = (await this.etapas.efectivos(trx, solicitud, etapa)).map(
        (e) => e.usuarioId,
      );
      const tipo = vencidas ? 'vencida' : 'por_aprobar';
      pendientes.push({
        clave: etapa.id,
        desde,
        aviso: { ...(await this.avisos.contenido(trx, solicitud, tipo)), destinatarios },
      });
    }
    return pendientes;
  }

  /** HU-049 CA2: las etapas abiertas que tienen fecha de vencimiento. */
  async conVencimiento(
    trx: Transaccion,
  ): Promise<{ etapaId: string; codigo: string; venceEn: Date }[]> {
    const plazos: { etapaId: string; codigo: string; venceEn: Date }[] = [];
    for (const etapa of await this.repositorio.etapasActivas(trx)) {
      if (!etapa.venceEn) continue;
      const solicitud = await this.repositorio.buscar(trx, etapa.solicitudId);
      if (solicitud?.estado !== 'En revisión' || !solicitud.codigo) continue;
      plazos.push({ etapaId: etapa.id, codigo: solicitud.codigo, venceEn: etapa.venceEn });
    }
    return plazos;
  }

  /** HU-004 CA3: los plazos continúan donde quedaron al pausar. */
  async reanudar(trx: Transaccion, pausadaDesde: Date, ahora: Date): Promise<void> {
    await this.repositorio.sumarPausa(trx, pausadaDesde, ahora);
    const calendario = await this.empresas.calendario(trx, await empresaDe(trx));
    for (const etapa of await this.repositorio.etapasConPlazoDesde(trx, pausadaDesde)) {
      const desde = etapa.inicio > pausadaDesde ? etapa.inicio : pausadaDesde;
      const limite = etapa.venceEn as Date;
      const venceEn = etapa.definicion.plazoDias
        ? sumarHabil(ahora, tiempoHabil(desde, limite, calendario), calendario)
        : new Date(limite.getTime() + (ahora.getTime() - desde.getTime()));
      await this.repositorio.actualizarEtapa(trx, etapa.id, { venceEn });
    }
  }

  /** HU-078 CA3: lo ya vencido no cambia; lo que falta se cuenta con el calendario nuevo. */
  async recalcular(trx: Transaccion, anterior: Calendario, nuevo: Calendario): Promise<void> {
    const ahora = this.reloj.ahora();
    for (const etapa of await this.repositorio.etapasConPlazoDesde(trx, ahora)) {
      if (!etapa.definicion.plazoDias) continue;
      const restante = tiempoHabil(ahora, etapa.venceEn as Date, anterior);
      await this.repositorio.actualizarEtapa(trx, etapa.id, {
        venceEn: sumarHabil(ahora, restante, nuevo),
      });
    }
  }

  private async avisarVencidas(trx: Transaccion, empresaId: string): Promise<void> {
    const ahora = this.reloj.ahora();
    for (const vencida of await this.repositorio.etapasPorAvisar(trx, ahora)) {
      const solicitud = await this.repositorio.buscar(trx, vencida.solicitudId, true);
      const etapa = await this.repositorio.etapaActiva(trx, vencida.solicitudId);
      if (!solicitud || etapa?.id !== vencida.id || etapa.vencidaNotificadaEn) continue;

      const aprobadores = (await this.etapas.efectivos(trx, solicitud, etapa)).map(
        (e) => e.usuarioId,
      );
      const destinatarios = [...aprobadores];
      for (const aprobador of aprobadores) {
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
