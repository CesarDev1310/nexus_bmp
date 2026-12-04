/** HU-013: quién debe decidir cada etapa. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { empresaDe, type Transaccion } from '../../../shared/base-de-datos';
import { Reloj } from '../../../shared/reloj';
import { AccesosService } from '../../accesos';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { type DefinicionEtapa, limiteDePlazo, type Resolucion, resolver } from '../domain/flujo';
import type { Etapa, Solicitud } from '../domain/solicitud';
import { AvisosService } from './avisos.service';
import { RepositorioSolicitudes } from './repositorios';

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
  ) {}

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
    solicitud: Solicitud,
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
    solicitud: Solicitud,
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
      venceEn: limiteDePlazo(inicio, definicion.plazoHoras),
      vencidaNotificadaEn: null,
      decididoPor: null,
      decididoEn: null,
    };
    await this.repositorio.insertarEtapa(trx, empresaId, etapa);
    await this.avisarAsignados(trx, empresaId, solicitud, etapa.id, aprobadores, etapa.id);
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
        etapa.id,
        nueva.aprobadores.length > 0 ? nuevos : [],
        `${etapa.id}:${actualizada.version}`,
      );
    }
  }

  private async avisarAsignados(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    etapaId: string,
    aprobadores: string[],
    clave: string,
  ): Promise<void> {
    const activa = await this.repositorio.etapaActiva(trx, solicitud.id);
    if (activa?.id === etapaId && activa.aprobadores.length === 0) {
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
    await this.avisos.avisar(
      trx,
      empresaId,
      solicitud,
      'por_aprobar',
      aprobadores,
      `por_aprobar:${clave}`,
    );
  }

  private async directos(
    trx: Transaccion,
    solicitud: Solicitud,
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
