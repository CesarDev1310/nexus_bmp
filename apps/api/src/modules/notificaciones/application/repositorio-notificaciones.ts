import type { Transaccion } from '../../../shared/base-de-datos';
import type { ConsultaPaginada } from '../../../shared/paginacion';
import type { Canales, TipoAviso } from '../domain/preferencias';

export type { Canales, TipoAviso };

export interface Notificacion {
  id: string;
  tipo: TipoAviso;
  titulo: string;
  solicitudId: string | null;
  enlace: string | null;
  creada: Date;
  leidaEn: Date | null;
}

export interface NotificacionNueva {
  usuarioId: string;
  tipo: TipoAviso;
  titulo: string;
  solicitudId: string | null;
  enlace: string | null;
  claveEvento: string;
  creada: Date;
}

export abstract class RepositorioNotificaciones {
  /** Devuelve false si ese usuario ya fue avisado de ese evento. */
  abstract insertar(
    trx: Transaccion,
    empresaId: string,
    nueva: NotificacionNueva,
  ): Promise<boolean>;

  abstract listar(
    trx: Transaccion,
    usuarioId: string,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Notificacion[]; total: number }>;

  /** Solo los eventos que la persona cambió alguna vez. */
  abstract preferencias(trx: Transaccion, usuarioId: string): Promise<Map<string, Canales>>;
  abstract guardarPreferencia(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    evento: TipoAviso,
    canales: Canales,
  ): Promise<void>;

  abstract noLeidas(trx: Transaccion, usuarioId: string): Promise<number>;

  /** Sin `id` marca todas. Devuelve false si el `id` no es de ese usuario. */
  abstract marcarLeidas(
    trx: Transaccion,
    usuarioId: string,
    ahora: Date,
    id?: string,
  ): Promise<boolean>;
}
