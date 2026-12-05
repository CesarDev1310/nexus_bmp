import type { Transaccion } from '../../../shared/base-de-datos';
import type { AlcanceApi } from '../domain/credencial';
import type { EstadoEntrega, EventoWebhook } from '../domain/webhook';

export interface Credencial {
  id: string;
  nombre: string;
  terminacion: string;
  alcances: AlcanceApi[];
  limiteMinuto: number;
  venceEl: string;
  creadaPor: string;
  fechaCreacion: Date;
  rotadaEn: Date | null;
  revocadaEn: Date | null;
  ultimoUso: Date | null;
}

export interface Webhook {
  id: string;
  nombre: string;
  url: string;
  eventos: EventoWebhook[];
  activo: boolean;
  version: number;
}

export interface Entrega {
  id: string;
  webhookId: string;
  webhook: string;
  eventoId: string;
  tipo: string;
  cuerpo: string;
  estado: EstadoEntrega;
  intentos: number;
  creada: Date;
  terminada: Date | null;
}

export type EntregaNueva = Pick<Entrega, 'webhookId' | 'eventoId' | 'tipo' | 'cuerpo' | 'creada'>;

export interface Anotacion {
  fecha: Date;
  credencialId: string | null;
  webhookId: string | null;
  operacion: string;
  resultado: number | null;
  exito: boolean;
  error: string | null;
}

export interface Registrada extends Anotacion {
  id: string;
  /** Nombre de la credencial o del webhook. */
  origen: string;
}

export interface FiltroRegistro {
  credencialId?: string;
  webhookId?: string;
  soloErrores?: boolean;
}

export abstract class RepositorioIntegraciones {
  abstract credenciales(trx: Transaccion): Promise<Credencial[]>;
  abstract credencial(trx: Transaccion, id: string, bloquear?: boolean): Promise<Credencial | null>;
  abstract porHuella(trx: Transaccion, huella: string): Promise<Credencial | null>;
  /** False si ya hay una vigente con ese nombre. */
  abstract insertarCredencial(
    trx: Transaccion,
    empresaId: string,
    credencial: Credencial,
    huella: string,
  ): Promise<boolean>;
  abstract rotar(
    trx: Transaccion,
    id: string,
    huella: string,
    terminacion: string,
    ahora: Date,
  ): Promise<void>;
  abstract revocar(trx: Transaccion, id: string, actorId: string, ahora: Date): Promise<void>;
  abstract usada(trx: Transaccion, id: string, ahora: Date): Promise<void>;

  abstract webhooks(trx: Transaccion): Promise<Webhook[]>;
  abstract webhook(trx: Transaccion, id: string, bloquear?: boolean): Promise<Webhook | null>;
  abstract secretoDe(trx: Transaccion, webhookId: string): Promise<Buffer>;
  /** False si el nombre ya existe. */
  abstract insertarWebhook(
    trx: Transaccion,
    empresaId: string,
    webhook: Webhook,
    secreto: Buffer,
    actorId: string,
    ahora: Date,
  ): Promise<boolean>;
  abstract nombreDeWebhookEnUso(
    trx: Transaccion,
    nombre: string,
    exceptoId: string,
  ): Promise<boolean>;
  abstract actualizarWebhook(
    trx: Transaccion,
    webhook: Webhook,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  abstract cambiarSecreto(trx: Transaccion, webhookId: string, secreto: Buffer): Promise<void>;

  /** No repite la pareja webhook y evento. */
  abstract encolar(trx: Transaccion, empresaId: string, entrega: EntregaNueva): Promise<void>;
  abstract reclamar(
    trx: Transaccion,
    ahora: Date,
    reservaHasta: Date,
    limite: number,
  ): Promise<Entrega[]>;
  abstract resolver(
    trx: Transaccion,
    id: string,
    estado: EstadoEntrega,
    intentos: number,
    proximo: Date,
    terminada: Date | null,
  ): Promise<void>;
  abstract entregas(
    trx: Transaccion,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Entrega[]; total: number }>;

  abstract anotar(trx: Transaccion, empresaId: string, anotacion: Anotacion): Promise<void>;
  abstract registro(
    trx: Transaccion,
    filtro: FiltroRegistro,
    desdeFecha: Date,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Registrada[]; total: number }>;
  abstract purgar(trx: Transaccion, anteriorA: Date): Promise<void>;
}
