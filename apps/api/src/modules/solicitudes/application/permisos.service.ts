import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { RecursoNoEncontrado } from '../../../shared/errores';
import type { Alcance, ContextoAcceso, Operacion } from '../../accesos';
import { DirectorioService } from '../../organizacion';
import type { Adjunto, Etapa, Evento, Resultado, Solicitud } from '../domain/solicitud';
import { EtapasService } from './etapas.service';
import { RepositorioSolicitudes, type Visibilidad } from './repositorios';

/** Lo que una persona puede sobre una solicitud que ve. */
export interface Permitido {
  solicitud: Solicitud;
  etapa: Etapa | null;
  esAutor: boolean;
  /** Decide hoy la etapa activa, por sí o como delegado (D-23). */
  esAprobador: boolean;
  /** El titular a quien representa (HU-059). */
  enNombreDe: string | null;
  esAdministrador: boolean;
  /** Solo accede a lo que vio al decidir (D-24). */
  instantanea: (Evento & { tipo: Resultado }) | null;
}

const AMPLITUD: Record<Alcance, number> = { propios: 0, area: 1, empresa: 2 };

/** Anular y reasignar: reservado a quien puede eliminar solicitudes en toda la empresa. */
export const esAdministrador = (acceso: ContextoAcceso): boolean =>
  acceso.efectivos.permisos.get('solicitudes.eliminar') === 'empresa';

/** HU-057: cierra quien puede editar solicitudes de toda la empresa. */
export const puedeCerrar = (acceso: ContextoAcceso): boolean =>
  acceso.efectivos.permisos.get('solicitudes.editar') === 'empresa';

/**
 * Autorización registro por registro (D-09): lo que no se puede ver no existe, y todo intento
 * queda auditado.
 */
@Injectable()
export class PermisosSolicitudService {
  constructor(
    private readonly repositorio: RepositorioSolicitudes,
    private readonly directorio: DirectorioService,
    private readonly etapas: EtapasService,
  ) {}

  /** Con `exportar`, lo visible se limita además al alcance de ese permiso. */
  async visibilidad(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion = 'consultar',
  ): Promise<Visibilidad> {
    const alcances = (['consultar', operacion] as const).map(
      (o) => acceso.efectivos.permisos.get(`solicitudes.${o}`) ?? 'propios',
    );
    const [alcance] = alcances.sort((a, b) => AMPLITUD[a] - AMPLITUD[b]);
    return {
      usuarioId: acceso.usuarioId,
      todaLaEmpresa: alcance === 'empresa',
      areas: alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
    };
  }

  async cargar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
    /** Cuándo llegó la petición: decide qué delegaciones rigen (HU-059 CA6). */
    instante?: Date,
  ): Promise<Permitido> {
    const solicitud = await this.repositorio.buscar(trx, id, bloquear);
    if (!solicitud) throw new RecursoNoEncontrado('solicitud', id);

    const etapa = await this.repositorio.etapaActiva(trx, id);
    const deciden = etapa ? await this.etapas.efectivos(trx, solicitud, etapa, instante) : [];
    const propio = deciden.find((e) => e.usuarioId === acceso.usuarioId);
    const base = {
      solicitud,
      etapa,
      esAutor: solicitud.solicitanteId === acceso.usuarioId,
      esAprobador: propio !== undefined,
      enNombreDe: propio?.enNombreDe ?? null,
      esAdministrador: esAdministrador(acceso),
      instantanea: null,
    };
    if (base.esAutor) return base;
    // Lo nunca enviado es solo de su autor, sin importar el alcance (HU-018 CA1).
    if (!solicitud.codigo) throw new RecursoNoEncontrado('solicitud', id);
    if (base.esAprobador) return base;
    // Quien delegó sigue viendo lo que tiene asignado.
    if (etapa?.aprobadores.includes(acceso.usuarioId)) return base;

    const visible = await this.visibilidad(trx, acceso);
    if (
      visible.todaLaEmpresa ||
      (solicitud.areaId !== null && visible.areas.includes(solicitud.areaId))
    ) {
      return base;
    }
    const decision = await this.repositorio.ultimaDecision(trx, id, acceso.usuarioId);
    if (decision) return { ...base, etapa: null, instantanea: decision };
    throw new RecursoNoEncontrado('solicitud', id);
  }

  /** HU-087 CA2 y HU-034 CA3: el adjunto hereda los permisos de la solicitud. */
  veAdjunto(acceso: ContextoAcceso, permitido: Permitido, adjunto: Adjunto): boolean {
    const visto = permitido.instantanea?.detalle.visto;
    if (permitido.instantanea) return visto?.adjuntos.includes(adjunto.id) ?? false;
    if (!adjunto.sensible) return true;
    return (
      permitido.esAutor ||
      permitido.esAprobador ||
      acceso.efectivos.especiales.has('documentos.sensibles')
    );
  }
}
