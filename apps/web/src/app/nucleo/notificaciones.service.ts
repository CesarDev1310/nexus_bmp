import { inject, Injectable, signal } from '@angular/core';
import { Api } from './api';

/** Por debajo de los 60 s que exige HU-040 CA4. */
export const SONDEO_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly api = inject(Api);
  readonly noLeidas = signal(0);

  /** La consulta no cuenta como actividad: no alarga la sesión (D-07). */
  async refrescar(): Promise<void> {
    try {
      const { total } = await this.api.get<{ total: number }>('/notificaciones/no-leidas');
      this.noLeidas.set(total);
    } catch {
      // Sin conexión o sin sesión: se reintenta en el siguiente sondeo.
    }
  }
}

export const topeVisual = (total: number): string => (total > 99 ? '99+' : String(total));
