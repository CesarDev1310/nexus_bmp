import { Component, computed, input } from '@angular/core';

export interface Barra {
  nombre: string;
  /** Lo que mide el largo de la barra. */
  valor: number;
  /** La cifra tal como se lee. */
  texto: string;
}

/**
 * Barras horizontales de una sola serie. Nombre y cifra van escritos, así que la barra es solo
 * un apoyo visual y no hace falta leyenda ni tabla aparte.
 */
@Component({
  selector: 'app-barras',
  host: { class: 'block' },
  template: `
    <ul class="mt-2 space-y-2">
      @for (barra of barras(); track barra.nombre) {
        <li [title]="barra.nombre + ': ' + barra.texto">
          <div class="flex flex-wrap justify-between gap-x-3 text-sm">
            <span class="min-w-0 break-words">{{ barra.nombre }}</span>
            <span class="font-semibold">{{ barra.texto }}</span>
          </div>
          <div class="mt-1 h-3" aria-hidden="true">
            <div class="h-full rounded-r bg-blue-700" [style.width.%]="largo(barra)"></div>
          </div>
        </li>
      } @empty {
        <li>Sin información.</li>
      }
    </ul>
  `,
})
export class Barras {
  readonly barras = input.required<Barra[]>();

  private readonly mayor = computed(() => Math.max(0, ...this.barras().map((b) => b.valor)));

  protected largo(barra: Barra): number {
    return this.mayor() === 0 ? 0 : (barra.valor / this.mayor()) * 100;
  }
}
