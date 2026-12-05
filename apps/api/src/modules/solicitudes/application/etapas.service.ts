/** HU-013, HU-059 y HU-078: quién debe decidir cada etapa y hasta cuándo. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { empresaDe, type Transaccion } from '../../../shared/base-de-datos';
import { diaEn } from '../../../shared/fechas';
import { Reloj } from '../../../shared/reloj';
import { AccesosService } from '../../accesos';
import { DIA_HABIL_MS, RepositorioEmpresas, sumarHabil } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { type Delegacion, type Efectivo, efectivos } from '../domain/delegacion';
import { type DefinicionEtapa, limiteDePlazo, type Resolucion, resolver } from '../domain/flujo';
import type { Etapa, Solicitud } from '../domain/solicitud';
import { AvisosService } from './avisos.service';
import { RepositorioDelegaciones, RepositorioSolicitudes } from './repositorios';

/** Lo que de una solicitud importa para saber quién puede decidirla. */
type Pedido = Pick<Solicitud, 'id' | 'solicitanteId' | 'areaId'>;

const mismos = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

@Injectable()
export class EtapasService {
  constructor(
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly accesos: AccesosService,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly avisos: AvisosService,
    private readonly delegaciones: RepositorioDelegaciones,
  ) {}

  /** HU-059 CA4: las que rigen ese día en la zona horaria de la empresa. */
  async vigentes(trx: Transaccion, instante = this.reloj.ahora()): Promise<Delegacion[]> {
    const empresa = await this.empresas.detalle(trx, await empresaDe(trx));
    return this.delegaciones.vigentes(trx, diaEn(empresa?.zonaHoraria ?? 'UTC', instante));
  }

  /** Quiénes deciden en ese instante, contando las delegaciones. */
  async efectivos(
    trx: Transaccion,
    solicitud: Pedido,
    etapa: Pick<Etapa, 'aprobadores' | 'ronda' | 'numero'>,
    instante?: Date,
  ): Promise<Efectivo[]> {
    const aplicables = (await this.vigentes(trx, instante)).filter((d) =>
      etapa.aprobadores.includes(d.titularId),
    );
    const puede = await this.habilitados(
      trx,
      solicitud,
      etapa.ronda,
      etapa.numero,
      aplicables.map((d) => d.delegadoId),
    );
    return efectivos(etapa.aprobadores, aplicables, (id) => puede.has(id));
  }

  /** Para la bandeja de pendientes: de quién recibe esa persona y en quién delegó. */
  async delegacionesDe(
    trx: Transaccion,
    usuarioId: string,
  ): Promise<{ titulares: string[]; delegadoEn?: string }> {
    const vigentes = await this.vigentes(trx);
    const elegibles = await this.accesos.elegibles(
      trx,
      vigentes.map((d) => d.delegadoId),
    );
    const activas = vigentes.filter((d) => elegibles.has(d.delegadoId));
    return {
      titulares: activas.filter((d) => d.delegadoId === usuarioId).map((d) => d.titularId),
      delegadoEn: activas.find((d) => d.titularId === usuarioId)?.delegadoId,
    };
  }

  /** CA4: quien decidió la etapa anterior de la misma ronda no decide esta. */
  async decisorAnterior(
    trx: Transaccion,
    solicitudId: string,
    ronda: number,
    numero: number,
  ): Promise<string | null> {
    const etapas = await this.repositorio.etapas(trx, solicitudId);
    const anterior = etapas.find(
      (e) => e.ronda === ronda && e.numero === numero - 1 && e.decididoPor,
    );
    return anterior?.decididoPor ?? null;
  }

  /** De los candidatos, quienes pueden decidir esa etapa (D-23 y CA4). */
  async habilitados(
    trx: Transaccion,
    solicitud: Pedido,
    ronda: number,
    numero: number,
    candidatos: string[],
  ): Promise<Set<string>> {
    const elegibles = await this.accesos.elegibles(trx, [...new Set(candidatos)]);
    elegibles.delete(solicitud.solicitanteId);
    const anterior = await this.decisorAnterior(trx, solicitud.id, ronda, numero);
    if (anterior) elegibles.delete(anterior);
    return elegibles;
  }

  async resolver(
    trx: Transaccion,
    empresaId: string,
    solicitud: Pedido,
    definicion: DefinicionEtapa,
    ronda: number,
    numero: number,
  ): Promise<Resolucion> {
    const directos = await this.directos(trx, solicitud, definicion);
    const jefes = await this.directorio.jefesDesde(trx, solicitud.areaId);
    const empresa = await this.empresas.detalle(trx, empresaId);
    const respaldo = empresa?.aprobadorRespaldoId ?? null;
    const candidatos = [...directos, ...jefes, respaldo].filter((id): id is string => !!id);
    const habilitados = await this.habilitados(trx, solicitud, ronda, numero, candidatos);
    return resolver({
      tipo: definicion.tipo,
      directos,
      jefes,
      respaldo,
      valido: (id) => habilitados.has(id),
    });
  }

  /** CA2: los aprobadores se resuelven al iniciar cada etapa. */
  async iniciar(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    definicion: DefinicionEtapa,
    ronda: number,
    numero: number,
  ): Promise<void> {
    const { aprobadores, origen } = await this.resolver(
      trx,
      empresaId,
      solicitud,
      definicion,
      ronda,
      numero,
    );
    const inicio = this.reloj.ahora();
    const calendario = definicion.plazoDias ? await this.empresas.calendario(trx, empresaId) : null;
    const etapa: Etapa = {
      id: randomUUID(),
      solicitudId: solicitud.id,
      ronda,
      numero,
      definicion,
      estado: 'Activa',
      aprobadores,
      asignados: aprobadores,
      origen,
      inicio,
      venceEn: limiteDePlazo(inicio, definicion, (dias) =>
        sumarHabil(inicio, dias * DIA_HABIL_MS, calendario!),
      ),
      vencidaNotificadaEn: null,
      decididoPor: null,
      decididoEn: null,
    };
    await this.repositorio.insertarEtapa(trx, empresaId, etapa);
    await this.avisarAsignados(trx, empresaId, solicitud, etapa, aprobadores, etapa.id);
  }

  /** Avisa a quienes representan a otros en las etapas abiertas (HU-059). */
  async repartirDelegadas(trx: Transaccion): Promise<void> {
    const vigentes = await this.vigentes(trx);
    if (vigentes.length === 0) return;
    const empresaId = await empresaDe(trx);
    for (const abierta of await this.repositorio.etapasActivas(trx)) {
      if (!vigentes.some((d) => abierta.aprobadores.includes(d.titularId))) continue;
      const solicitud = await this.repositorio.buscar(trx, abierta.solicitudId, true);
      const etapa = await this.repositorio.etapaActiva(trx, abierta.solicitudId);
      if (!solicitud || !etapa || solicitud.estado !== 'En revisión') continue;
      const lista = await this.efectivos(trx, solicitud, etapa);
      await this.avisarDelegados(trx, empresaId, solicitud, etapa, lista);
    }
  }

  /** HU-058: el nuevo aprobador, o su delegado, recibe el aviso. */
  avisarReasignada(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    etapa: Etapa,
    clave: string,
  ): Promise<void> {
    return this.avisarAsignados(
      trx,
      empresaId,
      solicitud,
      etapa,
      etapa.aprobadores,
      clave,
      'reasignada',
    );
  }

  private async avisarDelegados(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    etapa: Etapa,
    lista: Efectivo[],
  ): Promise<void> {
    const delegados = lista.filter((e) => e.enNombreDe !== null);
    for (const delegado of delegados) {
      await this.avisos.avisar(
        trx,
        empresaId,
        solicitud,
        'delegada',
        [delegado.usuarioId],
        `delegada:${etapa.id}:${delegado.delegacionId}`,
      );
    }
    // Si después dejan de representar, reciben 409 y no 404.
    const nuevos = delegados.map((d) => d.usuarioId).filter((id) => !etapa.asignados.includes(id));
    if (nuevos.length > 0) {
      await this.repositorio.actualizarEtapa(trx, etapa.id, {
        asignados: [...etapa.asignados, ...nuevos],
      });
    }
  }

  /**
   * CA5: si un aprobador deja de ser elegible o cambia el organigrama, las etapas abiertas se
   * resuelven de nuevo sin reiniciar el plazo. Corre en la transacción del cambio.
   */
  async reevaluar(trx: Transaccion, soloSinAprobador = false): Promise<void> {
    const empresaId = await empresaDe(trx);
    for (const abierta of await this.repositorio.etapasActivas(trx)) {
      if (soloSinAprobador && abierta.origen !== 'sin_aprobador') continue;
      // Primero la solicitud: ordena este cambio con las decisiones simultáneas (CA8).
      const solicitud = await this.repositorio.buscar(trx, abierta.solicitudId, true);
      const etapa = await this.repositorio.etapaActiva(trx, abierta.solicitudId);
      if (!solicitud || !etapa || solicitud.estado !== 'En revisión') continue;

      // CA7: la reasignación manual prevalece mientras la persona pueda decidir.
      if (etapa.origen === 'reasignacion') {
        const siguen = await this.habilitados(
          trx,
          solicitud,
          etapa.ronda,
          etapa.numero,
          etapa.aprobadores,
        );
        if (etapa.aprobadores.every((id) => siguen.has(id))) continue;
      }
      const nueva = await this.resolver(
        trx,
        empresaId,
        solicitud,
        etapa.definicion,
        etapa.ronda,
        etapa.numero,
      );
      if (mismos(etapa.aprobadores, nueva.aprobadores)) continue;

      await this.repositorio.actualizarEtapa(trx, etapa.id, {
        aprobadores: nueva.aprobadores,
        asignados: [...new Set([...etapa.asignados, ...nueva.aprobadores])],
        origen: nueva.origen,
      });
      const ahora = this.reloj.ahora();
      const actualizada = await this.repositorio.actualizar(trx, solicitud, {}, ahora);
      await this.repositorio.anotar(trx, empresaId, solicitud.id, {
        tipo: 'aprobadores',
        usuarioId: null,
        fecha: ahora,
        ronda: etapa.ronda,
        etapa: etapa.numero,
        comentario: null,
        detalle: { de: etapa.aprobadores, a: nueva.aprobadores },
      });
      const nuevos = nueva.aprobadores.filter((id) => !etapa.aprobadores.includes(id));
      await this.avisarAsignados(
        trx,
        empresaId,
        actualizada,
        (await this.repositorio.etapaActiva(trx, actualizada.id))!,
        nueva.aprobadores.length > 0 ? nuevos : [],
        `${etapa.id}:${actualizada.version}`,
      );
    }
  }

  private async avisarAsignados(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    etapa: Etapa,
    destinatarios: string[],
    clave: string,
    tipo: 'por_aprobar' | 'reasignada' = 'por_aprobar',
  ): Promise<void> {
    if (etapa.aprobadores.length === 0) {
      // CA3: sin candidatos se avisa al administrador.
      await this.avisos.avisar(
        trx,
        empresaId,
        solicitud,
        'sin_aprobador',
        await this.accesos.administradores(trx),
        `sin_aprobador:${clave}`,
      );
      return;
    }
    const lista = await this.efectivos(trx, solicitud, { ...etapa, aprobadores: destinatarios });
    await this.avisos.avisar(
      trx,
      empresaId,
      solicitud,
      tipo,
      lista.filter((e) => e.enNombreDe === null).map((e) => e.usuarioId),
      `${tipo}:${clave}`,
    );
    await this.avisarDelegados(trx, empresaId, solicitud, etapa, lista);
  }

  private async directos(
    trx: Transaccion,
    solicitud: Pedido,
    definicion: DefinicionEtapa,
  ): Promise<string[]> {
    if (definicion.tipo === 'usuario') return definicion.usuarioId ? [definicion.usuarioId] : [];
    if (definicion.tipo !== 'rol' || !definicion.rolId) return [];
    const conRol = await this.accesos.usuariosConRol(trx, definicion.rolId);
    if (definicion.ambito !== 'area') return conRol;
    const personas = await this.directorio.integrantes(trx, conRol);
    return conRol.filter(
      (id) => solicitud.areaId !== null && personas.get(id)?.areaId === solicitud.areaId,
    );
  }
}
