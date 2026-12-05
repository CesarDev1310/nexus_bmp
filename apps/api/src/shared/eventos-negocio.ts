/**
 * Hechos de negocio que otros módulos pueden escuchar (HU-038). Quien los emite no sabe quién
 * escucha: así solicitudes y tareas no dependen de las automatizaciones.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { Transaccion } from './base-de-datos';

export type EntidadDeHecho = 'solicitud' | 'tarea';
export type TipoDeHecho = 'creacion' | 'actualizacion' | 'cambio_estado';

export interface Hecho {
  entidad: EntidadDeHecho;
  entidadId: string;
  evento: TipoDeHecho;
  /** La versión del registro tras el cambio: identifica el hecho. */
  version: number;
  /** Lo que las condiciones pueden comparar. */
  datos: Record<string, string | null>;
}

/** `nivel`: cuántas automatizaciones seguidas llevaron hasta este hecho. */
type Oyente = (trx: Transaccion, hecho: Hecho, nivel: number) => Promise<void>;

@Injectable()
export class EventosDeNegocio {
  private readonly oyentes: Oyente[] = [];
  private readonly cadena = new AsyncLocalStorage<number>();

  alOcurrir(oyente: Oyente): void {
    this.oyentes.push(oyente);
  }

  /** Lo que ocurra dentro nace de una automatización de ese nivel (HU-038 CA4). */
  encadenado<T>(nivel: number, accion: () => Promise<T>): Promise<T> {
    return this.cadena.run(nivel, accion);
  }

  /** En la transacción del hecho: o se guardan ambos o ninguno. */
  async emitir(trx: Transaccion, hecho: Hecho): Promise<void> {
    for (const oyente of this.oyentes) await oyente(trx, hecho, this.cadena.getStore() ?? 0);
  }
}
