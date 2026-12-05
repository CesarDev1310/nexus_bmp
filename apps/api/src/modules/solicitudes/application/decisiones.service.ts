/** HU-020, HU-056 CA5 y HU-058: lo que hacen aprobadores y administradores. */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { AccesoDenegado, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import type { TipoAvisoSolicitud } from '../../notificaciones';
import { etapasDeRuta } from '../domain/flujo';
import {
  esDeGastos,
  type Etapa,
  EstadoEtapa,
  EstadoSolicitud,
  Evento,
  Resultado,
  Solicitud,
} from '../domain/solicitud';
import { AvisosService } from './avisos.service';
import { EtapasService } from './etapas.service';
import { type Permitido, PermisosSolicitudService } from './permisos.service';
import { RepositorioAdjuntos, RepositorioSolicitudes, RepositorioTipos } from './repositorios';
import { estadoNoPermite, noAplicaAUnGasto } from './solicitudes.service';

const MINIMO_COMENTARIO = 10;

const EFECTOS: Record<
  Resultado,
  { etapa: EstadoEtapa; accion: Accion; solicitud: EstadoSolicitud; aviso: TipoAvisoSolicitud }
> = {
  aprobacion: {
    etapa: 'Aprobada',
    accion: 'solicitud.aprobacion',
    solicitud: 'Aprobada',
    aviso: 'aprobada',
  },
  rechazo: {
    etapa: 'Rechazada',
    accion: 'solicitud.rechazo',
    solicitud: 'Rechazada',
    aviso: 'rechazada',
  },
  observacion: {
    etapa: 'Observada',
    accion: 'solicitud.observacion',
    solicitud: 'Observada',
    aviso: 'observada',
  },
};

type EnRevision = Permitido & { etapa: Etapa };

@Injectable()
export class DecisionesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly adjuntos: RepositorioAdjuntos,
    private readonly permisos: PermisosSolicitudService,
    private readonly etapas: EtapasService,
    private readonly avisos: AvisosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Solo se registra la primera decisión; las demás reciben 409 (CA4). */
  decidir(
    acceso: ContextoAcceso,
    id: string,
    resultado: Resultado,
    version: number,
    comentario: string | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    const { empresaId, usuarioId } = acceso;
    // HU-059 CA6: cuenta el momento en que llegó, no el de después de esperar un bloqueo.
    const recibida = this.reloj.ahora();
    return this.db.enEmpresa(empresaId, async (trx) => {
      const permitido = await this.paraDecidir(trx, acceso, id, recibida);
      const { solicitud, etapa } = this.vigente(permitido, version);
      const habilitados = await this.etapas.habilitados(trx, solicitud, etapa.ronda, etapa.numero, [
        usuarioId,
      ]);
      if (!permitido.esAprobador || !habilitados.has(usuarioId)) {
        throw new AccesoDenegado('solicitud', id);
      }
      if (resultado !== 'aprobacion' && [...(comentario ?? '')].length < MINIMO_COMENTARIO) {
        throw new ErrorValidacion(
          `Explique su decisión con al menos ${MINIMO_COMENTARIO} caracteres.`,
          'comentario',
        );
      }

      const efecto = EFECTOS[resultado];
      const flujo = await this.tipos.flujo(trx, solicitud.tipoId, solicitud.flujoVersion as number);
      const siguiente =
        resultado === 'aprobacion' ? etapasDeRuta(flujo, solicitud.ruta)[etapa.numero] : undefined;
      const representado: Record<string, string> = permitido.enNombreDe
        ? { enNombreDe: permitido.enNombreDe }
        : {};
      const estado: EstadoSolicitud = siguiente ? 'En revisión' : efecto.solicitud;
      const vigentes = (await this.adjuntos.deSolicitud(trx, id)).filter((a) => !a.retiradoEn);
      const ahora = this.reloj.ahora();

      await this.repositorio.actualizarEtapa(trx, etapa.id, {
        estado: efecto.etapa,
        decididoPor: usuarioId,
        decididoEn: ahora,
      });
      const decidida = await this.repositorio.actualizar(
        trx,
        solicitud,
        { estado, etapaActual: siguiente ? etapa.numero + 1 : etapa.numero },
        ahora,
      );
      await this.anotar(trx, acceso, decidida, {
        tipo: resultado,
        etapa: etapa.numero,
        comentario: comentario || null,
        detalle: {
          ...representado,
          visto: {
            asunto: solicitud.asunto,
            valores: solicitud.valores,
            adjuntos: vigentes.map((a) => a.id),
            estado,
          },
        },
      });

      if (siguiente) {
        await this.etapas.iniciar(
          trx,
          empresaId,
          decidida,
          siguiente,
          etapa.ronda,
          etapa.numero + 1,
        );
      } else {
        await this.avisos.avisar(
          trx,
          empresaId,
          decidida,
          efecto.aviso,
          [decidida.solicitanteId],
          `${efecto.aviso}:${etapa.id}`,
        );
      }
      await this.auditar(trx, acceso, efecto.accion, id, origen, {
        etapa: etapa.numero,
        ...representado,
      });
    });
  }

  /** HU-056 CA5 y CA6. */
  anular(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const permitido = await this.comoAdministrador(trx, acceso, id);
      const { solicitud, etapa } = this.vigente(permitido, version);
      const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
      if (esDeGastos(tipo?.sistema)) throw noAplicaAUnGasto();
      const ahora = this.reloj.ahora();
      await this.repositorio.actualizarEtapa(trx, etapa.id, { estado: 'Anulada' });
      const anulada = await this.repositorio.actualizar(
        trx,
        solicitud,
        { estado: 'Cancelada' },
        ahora,
      );
      await this.anotar(trx, acceso, anulada, {
        tipo: 'anulacion',
        etapa: etapa.numero,
        comentario: motivo,
      });
      await this.avisos.avisar(
        trx,
        acceso.empresaId,
        anulada,
        'anulada',
        [anulada.solicitanteId],
        `anulada:${id}`,
      );
      await this.auditar(trx, acceso, 'solicitud.anulacion', id, origen, { motivo });
    });
  }

  /** HU-058: cambia quién decide, sin decidir ni reiniciar el plazo. */
  reasignar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    aprobadorId: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const permitido = await this.comoAdministrador(trx, acceso, id);
      const { solicitud, etapa } = this.vigente(permitido, version);
      const habilitados = await this.etapas.habilitados(trx, solicitud, etapa.ronda, etapa.numero, [
        aprobadorId,
      ]);
      if (!habilitados.has(aprobadorId)) {
        throw new ErrorValidacion(
          'Elija un usuario activo, que no sea solo Auditor, ni el solicitante, ni quien ' +
            'decidió la etapa anterior.',
          'aprobadorId',
        );
      }
      const a = [aprobadorId];
      await this.repositorio.actualizarEtapa(trx, etapa.id, {
        aprobadores: a,
        asignados: [...new Set([...etapa.asignados, aprobadorId])],
        origen: 'reasignacion',
      });
      const reasignada = await this.repositorio.actualizar(trx, solicitud, {}, this.reloj.ahora());
      await this.anotar(trx, acceso, reasignada, {
        tipo: 'reasignacion',
        etapa: etapa.numero,
        comentario: motivo,
        detalle: { de: etapa.aprobadores, a },
      });
      await this.etapas.avisarReasignada(
        trx,
        acceso.empresaId,
        reasignada,
        (await this.repositorio.etapaActiva(trx, id))!,
        `${etapa.id}:${reasignada.version}`,
      );
      await this.auditar(trx, acceso, 'solicitud.reasignacion', id, origen, {
        motivo,
        de: etapa.aprobadores,
        a,
      });
    });
  }

  /**
   * Quien estuvo asignado sigue sabiendo que la solicitud existe: recibe 409 y no 404 cuando
   * otro cambio se registró antes (HU-013 CA8).
   */
  private async paraDecidir(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    recibida: Date,
  ): Promise<Permitido> {
    try {
      return await this.permisos.cargar(trx, acceso, id, true, recibida);
    } catch (error) {
      if (
        !(error instanceof RecursoNoEncontrado) ||
        !(await this.repositorio.fueAsignado(trx, id, acceso.usuarioId))
      ) {
        throw error;
      }
      const solicitud = await this.repositorio.buscar(trx, id, true);
      if (!solicitud) throw error;
      throw estadoNoPermite(solicitud.estado);
    }
  }

  private async comoAdministrador(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
  ): Promise<Permitido> {
    const permitido = await this.permisos.cargar(trx, acceso, id, true);
    if (!permitido.esAdministrador) throw new AccesoDenegado('solicitud', id);
    return permitido;
  }

  private vigente(permitido: Permitido, version: number): EnRevision {
    const { solicitud, etapa } = permitido;
    if (solicitud.estado !== 'En revisión' || solicitud.version !== version || !etapa) {
      throw estadoNoPermite(solicitud.estado);
    }
    return { ...permitido, etapa };
  }

  private anotar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitud: Solicitud,
    evento: Pick<Evento, 'tipo' | 'etapa' | 'comentario'> & Partial<Pick<Evento, 'detalle'>>,
  ): Promise<void> {
    return this.repositorio.anotar(trx, acceso.empresaId, solicitud.id, {
      usuarioId: acceso.usuarioId,
      fecha: this.reloj.ahora(),
      ronda: solicitud.ronda,
      detalle: {},
      ...evento,
    });
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'solicitud',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
