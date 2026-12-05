import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { descargarExportacion } from '../nucleo/exportar';
import { Mensajes } from './mensajes';

/** Botones XLSX y CSV de un listado filtrado (sección 2.2). */
@Component({
  selector: 'app-exportar',
  imports: [Mensajes],
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="boton-secundario"
        [disabled]="envio.ocupado()"
        (click)="exportar('xlsx')"
      >
        Exportar XLSX
      </button>
      <button
        type="button"
        class="boton-secundario"
        [disabled]="envio.ocupado()"
        (click)="exportar('csv')"
      >
        Exportar CSV
      </button>
      @if (generando()) {
        <p role="status">Generando el archivo. Se descargará al terminar.</p>
      }
    </div>
    <app-mensajes [envio]="envio" />
  `,
})
export class Exportar {
  readonly ruta = input.required<string>();
  /** El filtro aplicado, no lo que se esté escribiendo. */
  readonly criterios = input.required<object>();
  /** Sin extensión. */
  readonly nombre = input.required<string>();

  private readonly api = inject(Api);
  protected readonly envio = new Envio();
  protected readonly generando = signal(false);
  private destruido = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
  }

  protected async exportar(formato: 'csv' | 'xlsx'): Promise<void> {
    await this.envio.ejecutar(() =>
      descargarExportacion(this.api, {
        ruta: this.ruta(),
        cuerpo: { ...this.criterios(), formato },
        nombre: `${this.nombre()}.${formato}`,
        generando: (enCurso) => this.generando.set(enCurso),
        cancelada: () => this.destruido,
      }),
    );
  }
}
