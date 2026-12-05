import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import type { Existencia } from './modelos';

/** Productos que están en su mínimo o por debajo, para el panel de inicio (HU-029 CA6). */
@Component({
  selector: 'app-stock-minimo',
  imports: [RouterLink, Mensajes],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-stock-minimo">
      <h2 id="t-stock-minimo" class="text-lg font-semibold">Stock mínimo</h2>
      <app-mensajes [envio]="envio" />
      @if (datos(); as lista) {
        <ul class="divide-y divide-slate-200">
          @for (fila of lista.elementos; track fila.productoId + fila.almacenId) {
            <li class="flex flex-wrap justify-between gap-x-3 py-1">
              <a
                class="min-w-0 break-words"
                [routerLink]="['/inventario/productos', fila.productoId]"
              >
                {{ fila.producto }} · {{ fila.almacen }}
              </a>
              <span>{{ fila.cantidad }} de mínimo {{ fila.minimo }}</span>
            </li>
          } @empty {
            <li class="py-1">Ningún producto está en su mínimo.</li>
          }
        </ul>
        @if (lista.total > lista.elementos.length) {
          <p class="mt-2">
            <a routerLink="/inventario" [queryParams]="{ bajoMinimo: true }">
              Ver los {{ lista.total }}
            </a>
          </p>
        }
      }
    </section>
  `,
})
export class StockMinimo {
  protected readonly envio = new Envio();
  protected readonly datos = signal<Pagina<Existencia> | null>(null);

  constructor() {
    const api = inject(Api);
    void this.envio.ejecutar(async () => {
      this.datos.set(
        await api.get<Pagina<Existencia>>('/inventario/existencias', {
          bajoMinimo: true,
          tamano: 5,
        }),
      );
    });
  }
}
