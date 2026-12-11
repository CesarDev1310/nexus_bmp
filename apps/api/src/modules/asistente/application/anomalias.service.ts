/**
 * HU-045 CA2 y CA3: anomalías con su criterio explicado. Son informativas: nada se bloquea ni se
 * corrige solo, y cada una espera la revisión de una persona.
 */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { DetectoresDeAnomalias, type AnomaliaDetectada } from '../../../shared/ia';
import type { ConsultaPaginada, Pagina } from '../../../shared/paginacion';
import { pagina } from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { type Modulo, RepositorioEmpresas } from '../../empresas';
import { NotificacionesService } from '../../notificaciones';
import { type Anomalia, type EstadoAnomalia, RepositorioIA } from './repositorio-ia';

const DIA_MS = 86_400_000;
/** El análisis manual no se repite en menos de este tiempo. */
const ESPERA_MANUAL_MS = 10 * 60_000;

export interface VistaAnomalia extends Anomalia {
  puedeRevisar: boolean;
}

@Injectable()
export class AnomaliasService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIA,
    private readonly detectores: DetectoresDeAnomalias,
    private readonly empresas: RepositorioEmpresas,
    private readonly accesos: AccesosService,
    private readonly notificaciones: NotificacionesService,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
    private readonly registro: Registro,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'anomalias', ejecutar: () => this.revisarEmpresas() });
  }

  /** Quien ve anomalías de un módulo ve ese módulo en toda la empresa. */
  private modulosVisibles(acceso: ContextoAcceso): string[] {
    if (acceso.efectivos.permisos.get('reportes.consultar') !== 'empresa') return [];
    return [...new Set(this.detectores.todos().map((d) => d.modulo))].filter(
      (modulo) =>
        acceso.modulos.includes(modulo as Modulo) &&
        acceso.efectivos.permisos.get(`${modulo}.consultar`) === 'empresa',
    );
  }

  listar(
    acceso: ContextoAcceso,
    estado: EstadoAnomalia | undefined,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaAnomalia>> {
    const puedeRevisar = !acceso.efectivos.auditorPuro;
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { elementos, total } = await this.repositorio.listarAnomalias(
        trx,
        { estado, modulos: this.modulosVisibles(acceso) },
        consulta,
      );
      return pagina(
        elementos.map((a) => ({ ...a, puedeRevisar: puedeRevisar && a.estado === 'pendiente' })),
        total,
        consulta,
      );
    });
  }

  /** CA3: confirmar o descartar es una decisión humana, con su nota y su rastro. */
  revisar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    revision: { estado: 'confirmada' | 'descartada'; nota: string | null },
    origen: OrigenPeticion,
  ): Promise<void> {
    if (acceso.efectivos.auditorPuro) throw new AccesoDenegado('anomalia', id);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const anomalia = await this.repositorio.buscarAnomalia(trx, id);
      if (!anomalia || !this.modulosVisibles(acceso).includes(anomalia.modulo)) {
        throw new RecursoNoEncontrado('anomalia', id);
      }
      if (anomalia.estado !== 'pendiente') {
        throw new Conflicto('TRANSICION_INVALIDA', 'Esta anomalía ya fue revisada.');
      }
      const guardada = await this.repositorio.revisarAnomalia(trx, id, version, {
        ...revision,
        usuarioId: acceso.usuarioId,
        ahora: this.reloj.ahora(),
      });
      if (!guardada) throw new ConflictoVersion();
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'anomalia.revision',
          entidad: 'anomalia',
          entidadId: id,
          resultado: 'exito',
          detalle: { regla: anomalia.regla, estado: revision.estado, nota: revision.nota },
        },
        origen,
      );
    });
  }

  /** Búsqueda a pedido de quien revisa. Sin colas ni esperas: corre y responde. */
  async analizarAhora(acceso: ContextoAcceso, origen: OrigenPeticion): Promise<{ nuevas: number }> {
    if (acceso.efectivos.auditorPuro) throw new AccesoDenegado('anomalia');
    const ahora = this.reloj.ahora();
    const { habilitado, ultimoAnalisis } = await this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.repositorio.configuracion(trx),
    );
    if (!habilitado) {
      throw new Conflicto('ASISTENTE_DESHABILITADO', 'El asistente no está habilitado.');
    }
    if (ultimoAnalisis && ahora.getTime() - ultimoAnalisis.getTime() < ESPERA_MANUAL_MS) {
      throw new Conflicto(
        'ANALISIS_RECIENTE',
        'Se analizó hace pocos minutos. Espere un poco antes de volver a pedirlo.',
      );
    }
    const nuevas = await this.analizar(acceso.empresaId, acceso.usuarioId, origen);
    return { nuevas };
  }

  /** Tarea periódica: cada empresa con el asistente habilitado, una vez al día. */
  async revisarEmpresas(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    const ahora = this.reloj.ahora();
    for (const { id } of activas) {
      const { habilitado, ultimoAnalisis } = await this.db.enEmpresa(id, (trx) =>
        this.repositorio.configuracion(trx),
      );
      if (!habilitado) continue;
      if (ultimoAnalisis && ahora.getTime() - ultimoAnalisis.getTime() < DIA_MS) continue;
      try {
        await this.analizar(id, null, { correlacionId: randomUUID(), ip: null });
      } catch (error) {
        this.registro.escribir('error', 'Falló el análisis de anomalías', {
          tipo: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }

  /** Corre los detectores de los módulos habilitados y guarda lo que aún no estaba. */
  private async analizar(
    empresaId: string,
    actorId: string | null,
    origen: OrigenPeticion,
  ): Promise<number> {
    const ahora = this.reloj.ahora();
    const empresa = await this.db.enEmpresa(empresaId, (trx) =>
      this.empresas.detalle(trx, empresaId),
    );
    if (!empresa) return 0;
    const encontradas: AnomaliaDetectada[] = [];
    for (const detector of this.detectores.todos()) {
      if (!empresa.modulos.includes(detector.modulo as Modulo)) continue;
      try {
        encontradas.push(
          ...(await this.db.enEmpresa(empresaId, (trx) => detector.detectar(trx, ahora))),
        );
      } catch (error) {
        // Una regla que falla no impide las demás.
        this.registro.escribir('error', 'Falló una regla de anomalías', {
          regla: detector.regla,
          tipo: error instanceof Error ? error.name : typeof error,
        });
      }
    }
    return this.db.enEmpresa(empresaId, async (trx) => {
      const candidatas = encontradas.map((a) => ({ ...a, id: randomUUID(), detectada: ahora }));
      const ids = new Set(await this.repositorio.insertarAnomalias(trx, empresaId, candidatas));
      await this.repositorio.marcarAnalisis(trx, empresaId, ahora);
      if (ids.size === 0) return 0;
      // Solo se avisa de lo que no se había señalado antes.
      const porModulo = new Map<string, number>();
      for (const a of candidatas) {
        if (ids.has(a.id)) porModulo.set(a.modulo, (porModulo.get(a.modulo) ?? 0) + 1);
      }
      await this.auditoria.registrar(
        trx,
        empresaId,
        {
          usuarioId: actorId,
          accion: 'anomalia.deteccion',
          entidad: 'empresa',
          entidadId: empresaId,
          resultado: 'exito',
          detalle: { nuevas: ids.size, encontradas: encontradas.length },
        },
        origen,
      );
      for (const [modulo, cantidad] of porModulo) {
        const destinatarios = await this.accesos.conPermisoEnEmpresa(trx, [
          ['reportes', 'consultar'],
          [modulo as Modulo, 'consultar'],
        ]);
        await this.notificaciones.notificar(trx, {
          empresaId,
          destinatarios,
          tipo: 'anomalia',
          titulo: `Hay anomalías por revisar en ${modulo} (${cantidad})`,
          asunto: 'Anomalías por revisar',
          enlace: '/reportes/anomalias',
          claveEvento: `anomalias:${empresaId}:${modulo}:${[...ids][0]}`,
          correo: { codigo: String(cantidad), tipoSolicitud: 'Anomalías', estado: 'Por revisar' },
        });
      }
      return ids.size;
    });
  }
}
