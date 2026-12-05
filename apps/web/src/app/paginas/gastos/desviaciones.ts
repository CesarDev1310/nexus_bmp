import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import type { Presupuestos } from './modelos';

/** Presupuestos que ya alcanzaron algún umbral, para el panel de inicio (HU-033 CA4). */
@Component({
  selector: 'app-desviaciones',
  imports: [RouterLink, Mensajes],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-desviaciones">
      <h2 id="t-desviaciones" class="text-lg font-semibold">Presupuestos</h2>
      <app-mensajes [envio]="envio" />
      @if (datos(); as vista) {
        <ul class="divide-y divide-slate-200">
          @for (p of vista.elementos; track p.id) {
            <li class="flex flex-wrap justify-between gap-x-3 py-1">
              <span class="min-w-0 break-words">
                {{ p.area.nombre }} · {{ p.categoria.nombre }} · {{ p.periodo }}
              </span>
              <span class="tabular-nums" [class.text-red-700]="p.sobregiro">
                {{ p.porcentaje === null ? '' : p.porcentaje + ' %' }}
                {{ p.sobregiro ? '· Sobregiro' : '' }}
              </span>
            </li>
          } @empty {
            <li class="py-1">Ningún presupuesto aprobado alcanzó sus umbrales.</li>
          }
        </ul>
        <p class="mt-2"><a routerLink="/presupuestos">Ver presupuestos</a></p>
      }
    </section>
  `,
})
export class Desviaciones {
  protected readonly envio = new Envio();
  protected readonly datos = signal<Presupuestos | null>(null);

  constructor() {
    const api = inject(Api);
    void this.envio.ejecutar(async () => {
      const todos = await api.get<Presupuestos>('/presupuestos', { estado: 'Aprobado' });
      const umbral = Math.min(...todos.umbrales);
      this.datos.set({
        ...todos,
        elementos: todos.elementos.filter(
          (p) => p.sobregiro || (p.porcentaje !== null && Number(p.porcentaje) >= umbral),
        ),
      });
    });
  }
}
