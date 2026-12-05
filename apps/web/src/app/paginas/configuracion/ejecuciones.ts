import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

interface Ejecucion {
  id: string;
  regla: string;
  entidad: 'solicitud' | 'tarea';
  entidadId: string;
  estado: string;
  intentos: number;
  error: string | null;
  creada: string;
}

/** Lo que hicieron las reglas, con reintento manual de lo fallido (HU-039). */
@Component({
  selector: 'app-ejecuciones',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Paginador, FechaPipe],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-ejecuciones">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-ejecuciones" class="text-lg font-semibold">Ejecuciones</h2>
        <button type="button" class="boton-secundario" (click)="ver(1)">Actualizar</button>
      </div>
      <app-mensajes [envio]="envio" />
      <app-campo class="mt-2 max-w-xs" etiqueta="Estado de la ejecución">
        <select class="campo" name="estado" [(ngModel)]="estado" (ngModelChange)="ver(1)">
          <option value="">Todos</option>
          <option value="Pendiente">Pendiente</option>
          <option value="Exitosa">Exitosa</option>
          <option value="Fallida">Fallida</option>
          <option value="Omitida">Omitida</option>
        </select>
      </app-campo>
      @if (lista(); as pagina) {
        <ul class="mt-2 divide-y divide-slate-200">
          @for (item of pagina.elementos; track item.id) {
            <li class="py-2 break-words">
              <strong>{{ item.estado }}</strong> · {{ item.regla }}
              <span class="block text-sm text-slate-600">
                {{ item.creada | fecha: true }} · Intentos: {{ item.intentos }} ·
                <a [routerLink]="enlace(item)">Ver {{ item.entidad }}</a>
              </span>
              @if (item.error) {
                <span class="block text-sm text-red-700">{{ item.error }}</span>
              }
              @if (item.estado === 'Fallida') {
                <button
                  type="button"
                  class="boton-secundario mt-1"
                  [disabled]="envio.ocupado()"
                  [attr.aria-label]="'Reintentar ' + item.regla"
                  (click)="reintentar(item.id, pagina.pagina)"
                >
                  Reintentar
                </button>
              }
            </li>
          } @empty {
            <li class="py-2">No hay ejecuciones.</li>
          }
        </ul>
        <app-paginador
          [pagina]="pagina.pagina"
          [tamano]="pagina.tamano"
          [total]="pagina.total"
          (cambiar)="ver($event)"
        />
      }
    </section>
  `,
})
export class Ejecuciones {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Ejecucion> | null>(null);
  protected estado = '';

  constructor() {
    void this.ver(1);
  }

  protected enlace(item: Ejecucion): string[] {
    return [item.entidad === 'tarea' ? '/tareas' : '/solicitudes', item.entidadId];
  }

  protected async ver(pagina: number): Promise<void> {
    await this.envio.ejecutar(() => this.cargar(pagina));
  }

  protected async reintentar(id: string, pagina: number): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(`/automatizaciones/ejecuciones/${id}/reintento`, {});
      await this.cargar(pagina);
    }, 'Se reintentará en unos instantes.');
  }

  private async cargar(pagina: number): Promise<void> {
    this.lista.set(
      await this.api.get<Pagina<Ejecucion>>('/automatizaciones/ejecuciones', {
        estado: this.estado || undefined,
        pagina,
      }),
    );
  }
}
