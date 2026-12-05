/** HU-081 CA1: eventos disponibles, firma con marca de tiempo y reintentos. */
import { createHmac, randomBytes } from 'node:crypto';

export const EVENTOS_WEBHOOK = [
  'solicitud.creacion',
  'solicitud.actualizacion',
  'solicitud.cambio_estado',
  'tarea.creacion',
  'tarea.actualizacion',
  'tarea.cambio_estado',
] as const;
export type EventoWebhook = (typeof EVENTOS_WEBHOOK)[number];

export const ESTADOS_ENTREGA = ['Pendiente', 'Entregada', 'Fallida'] as const;
export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

export const CABECERA_FIRMA = 'X-Nexus-Firma';
export const CABECERA_EVENTO = 'X-Nexus-Evento';
export const CABECERA_EVENTO_ID = 'X-Nexus-Evento-Id';

const ESPERAS_SEG = [60, 300, 1800, 7200] as const;

/** Segundos hasta el próximo intento, o null si ya no quedan. */
export const esperaDeEntrega = (intentosHechos: number): number | null =>
  ESPERAS_SEG[intentosHechos - 1] ?? null;

export const nuevoSecretoDeFirma = (): string => `whsec_${randomBytes(32).toString('base64url')}`;

/** `t=<segundos>,v1=<HMAC-SHA256 de "t.cuerpo">`. Quien recibe debe rechazar marcas viejas. */
export function firmar(secreto: string, cuerpo: string, instante: Date): string {
  const t = Math.floor(instante.getTime() / 1000);
  const v1 = createHmac('sha256', secreto).update(`${t}.${cuerpo}`).digest('hex');
  return `t=${t},v1=${v1}`;
}
