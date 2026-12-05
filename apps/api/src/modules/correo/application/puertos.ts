import type { Transaccion } from '../../../shared/base-de-datos';

export interface Mensaje {
  destinatario: string;
  asunto: string;
  texto: string;
}

/** Puerto hacia el proveedor de correo (HU-079 CA1). */
export abstract class ProveedorCorreo {
  abstract enviar(mensaje: Mensaje): Promise<void>;
}

/**
 * Mensajes de texto. Todavía no hay proveedor: fuera de producción se simulan como correos al
 * simulador, y en producción la operación que los necesita no se ofrece.
 */
export abstract class ProveedorSms {
  abstract readonly disponible: boolean;
  abstract enviar(telefono: string, texto: string): Promise<void>;
}

export interface CorreoNuevo extends Mensaje {
  /** La misma clave no genera dos correos (HU-079 CA3). */
  claveEvento: string;
  empresaId: string | null;
  /** Aviso del trabajo diario: se pausa si la empresa está suspendida. */
  operativo: boolean;
}

export interface CorreoPendiente extends Mensaje {
  id: string;
  empresaId: string | null;
  operativo: boolean;
  intentos: number;
}

export const ESTADOS_ENVIO = ['Pendiente', 'Enviado', 'Fallido', 'Omitido'] as const;
export type EstadoEnvio = (typeof ESTADOS_ENVIO)[number];

/** HU-065 CA2: un envío, sin su contenido. */
export interface Envio {
  id: string;
  destinatario: string;
  asunto: string;
  estado: EstadoEnvio;
  intentos: number;
  causa: string | null;
  creado: Date;
  enviado: Date | null;
}

export interface ResumenCola {
  pendientes: number;
  fallidos: number;
}

export abstract class RepositorioCorreo {
  abstract encolar(trx: Transaccion, correo: CorreoNuevo, ahora: Date): Promise<void>;
  /** Reclama correos vencidos, reservándolos hasta `reservaHasta` frente a otras instancias. */
  abstract reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<CorreoPendiente[]>;
  abstract marcarEnviado(trx: Transaccion, id: string, ahora: Date): Promise<void>;
  /** `proximo` nulo: fallo definitivo. */
  abstract marcarFallo(
    trx: Transaccion,
    id: string,
    intentos: number,
    proximo: Date | null,
    error: string,
  ): Promise<void>;
  abstract posponer(trx: Transaccion, id: string, proximo: Date): Promise<void>;
  /** HU-073: borra la dirección y el contenido de lo dirigido a esa persona. */
  abstract anonimizar(trx: Transaccion, destinatario: string): Promise<void>;
  abstract resumen(trx: Transaccion): Promise<ResumenCola>;
  /** La cola no tiene RLS: se filtra siempre por la empresa de la sesión. */
  abstract envios(
    trx: Transaccion,
    empresaId: string,
    estado: EstadoEnvio | undefined,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Envio[]; total: number }>;
}
