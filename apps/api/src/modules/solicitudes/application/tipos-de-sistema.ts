/**
 * Lo que otro módulo agrega a un tipo de solicitud de la plataforma (HU-024 y HU-031). Así las
 * solicitudes no dependen de él: cada módulo se registra al arrancar y todo corre en la
 * transacción de la operación.
 */
import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import type { Valores } from '../domain/campos';
import type { Sistema, Solicitud } from '../domain/solicitud';

export interface Envio {
  /** Ya validados contra el formulario. */
  valores: Valores;
  /** Los del envío anterior; null en el primero. */
  anteriores: Valores | null;
  zonaHoraria: string;
}

export type SolicitudCambiada = Pick<
  Solicitud,
  | 'id'
  | 'codigo'
  | 'asunto'
  | 'solicitanteId'
  | 'areaId'
  | 'estado'
  | 'valores'
  | 'fechaCreacion'
  | 'fechaActualizacion'
  | 'version'
>;

export interface Extension {
  /** Antes de validar un envío, completa lo que pone el servidor. */
  completar?(trx: Transaccion, empresaId: string, solicitud: SolicitudCambiada): Promise<Valores>;
  /** Por qué su autor no puede enviarla ni cancelarla por separado, o null si puede. */
  retenida?(trx: Transaccion, solicitudId: string): Promise<string | null>;
  /** Lanza `ErrorValidacion` si algo no puede enviarse. */
  alEnviar?(trx: Transaccion, envio: Envio): Promise<void>;
  /** La solicitud se creó o cambió. */
  alCambiar?(trx: Transaccion, empresaId: string, solicitud: SolicitudCambiada): Promise<void>;
}

@Injectable()
export class TiposDeSistema {
  private readonly extensiones = new Map<Sistema, Extension>();

  registrar(sistema: Sistema, extension: Extension): void {
    this.extensiones.set(sistema, extension);
  }

  async completar(
    trx: Transaccion,
    sistema: Sistema | null,
    empresaId: string,
    solicitud: SolicitudCambiada,
  ): Promise<Valores> {
    const extension = sistema ? this.extensiones.get(sistema) : undefined;
    return (await extension?.completar?.(trx, empresaId, solicitud)) ?? solicitud.valores;
  }

  async retenida(trx: Transaccion, sistema: Sistema | null, id: string): Promise<string | null> {
    const extension = sistema ? this.extensiones.get(sistema) : undefined;
    return (await extension?.retenida?.(trx, id)) ?? null;
  }

  async enviada(trx: Transaccion, sistema: Sistema, envio: Envio): Promise<void> {
    await this.extensiones.get(sistema)?.alEnviar?.(trx, envio);
  }

  /** Los sistemas que quieren saber de cada cambio. */
  observados(): Sistema[] {
    return [...this.extensiones].filter(([, e]) => 'alCambiar' in e).map(([s]) => s);
  }

  async cambiada(
    trx: Transaccion,
    sistema: Sistema,
    empresaId: string,
    solicitud: SolicitudCambiada,
  ): Promise<void> {
    await this.extensiones.get(sistema)?.alCambiar?.(trx, empresaId, solicitud);
  }
}
