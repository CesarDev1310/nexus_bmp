import { signal } from '@angular/core';
import { type Fallo, falloDe } from './api';

/**
 * Estado de una acción: evita el doble envío, conserva lo escrito y expone el error general
 * y el de cada campo (sección 2.2).
 */
export class Envio {
  readonly ocupado = signal(false);
  readonly fallo = signal<Fallo | null>(null);
  readonly hecho = signal<string | null>(null);

  async ejecutar(accion: () => Promise<unknown>, mensaje?: string): Promise<boolean> {
    if (this.ocupado()) return false;
    this.ocupado.set(true);
    this.fallo.set(null);
    this.hecho.set(null);
    try {
      await accion();
      this.hecho.set(mensaje ?? null);
      return true;
    } catch (error) {
      this.fallo.set(falloDe(error));
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  errorDe(campo: string): string | null {
    const fallo = this.fallo();
    return fallo?.campo === campo ? fallo.mensaje : null;
  }

  limpiar(): void {
    this.fallo.set(null);
    this.hecho.set(null);
  }
}
