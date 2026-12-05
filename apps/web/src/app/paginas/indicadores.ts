import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { FechaPipe } from '../nucleo/formato';
import { Campo } from '../ui/campo';
import { Mensajes } from '../ui/mensajes';
import type { Referencia } from './solicitudes/modelos';

interface Indicador {
  decididas: number;
  promedioHoras: number | null;
  medianaHoras: number | null;
  enPlazo: number;
  medibles: number;
  cumplimiento: number | null;
}

interface Fila extends Indicador {
  id: string | null;
  nombre: string;
}

interface Indicadores {
  actualizado: string;
  total: Indicador;
  porTipo: Fila[];
  porArea: Fila[];
  porAprobador: Fila[];
}

const SIN_DATOS = 'sin información';

/** Tiempos de decisión y cumplimiento de plazos (HU-043). */
@Component({
  selector: 'app-indicadores',
  imports: [NgTemplateOutlet, FormsModule, FechaPipe, Campo, Mensajes],
  template: `
    <h1 class="titulo">Indicadores de aprobación</h1>
    <app-mensajes [envio]="envio" />
    <p class="mt-1 text-sm text-slate-600">
      El periodo se mide por el inicio de cada etapa. No cuentan las solicitudes canceladas ni los
      periodos de suspensión.
    </p>

    <form class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5" role="search" (ngSubmit)="cargar()">
      <app-campo etiqueta="Desde" [error]="envio.errorDe('desde')">
        <input class="campo" type="date" name="desde" [(ngModel)]="desde" />
      </app-campo>
      <app-campo etiqueta="Hasta" [error]="envio.errorDe('hasta')">
        <input class="campo" type="date" name="hasta" [(ngModel)]="hasta" />
      </app-campo>
      <app-campo etiqueta="Área">
        <select class="campo" name="areaId" [(ngModel)]="areaId">
          <option value="">Todas</option>
          @for (area of areas(); track area.id) {
            <option [value]="area.id">{{ area.nombre }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Tipo">
        <select class="campo" name="tipoId" [(ngModel)]="tipoId">
          <option value="">Todos</option>
          @for (tipo of tipos(); track tipo.id) {
            <option [value]="tipo.id">{{ tipo.nombre }}</option>
          }
        </select>
      </app-campo>
      <div class="col-span-2 flex items-end lg:col-span-1">
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">Consultar</button>
      </div>
    </form>

    @if (datos(); as d) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        Actualizado: {{ d.actualizado | fecha }}
      </p>
      <section class="tarjeta mt-2" aria-labelledby="t-general">
        <h2 id="t-general" class="text-lg font-semibold">General</h2>
        <ng-container *ngTemplateOutlet="cifras; context: { $implicit: d.total }" />
      </section>
      @for (grupo of grupos(d); track grupo.titulo) {
        <section class="tarjeta mt-4" [attr.aria-label]="grupo.titulo">
          <h2 class="text-lg font-semibold">{{ grupo.titulo }}</h2>
          <ul class="divide-y divide-slate-200">
            @for (fila of grupo.filas; track fila.id) {
              <li class="py-2 break-words">
                <h3 class="font-medium">{{ fila.nombre }}</h3>
                <ng-container *ngTemplateOutlet="cifras; context: { $implicit: fila }" />
              </li>
            } @empty {
              <li class="py-2">Sin información.</li>
            }
          </ul>
        </section>
      }
    }

    <ng-template #cifras let-i>
      <dl class="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
        <div>
          <dt class="text-sm text-slate-600">Tiempo promedio</dt>
          <dd class="font-semibold">{{ horas(i.promedioHoras) }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Tiempo mediano</dt>
          <dd class="font-semibold">{{ horas(i.medianaHoras) }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Cumplimiento</dt>
          <dd class="font-semibold">{{ cumplimiento(i) }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Etapas decididas</dt>
          <dd class="font-semibold">{{ i.decididas }}</dd>
        </div>
      </dl>
    </ng-template>
  `,
})
export class PaginaIndicadores {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly datos = signal<Indicadores | null>(null);
  protected readonly areas = signal<Referencia[]>([]);
  protected readonly tipos = signal<Referencia[]>([]);
  protected desde = '';
  protected hasta = '';
  protected areaId = '';
  protected tipoId = '';

  constructor() {
    void this.api
      .get<{ areas: Referencia[]; tipos: Referencia[] }>('/solicitudes/opciones')
      .then((opciones) => {
        this.areas.set(opciones.areas);
        this.tipos.set(opciones.tipos);
      })
      .catch(() => undefined);
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    const consulta = Object.fromEntries(
      Object.entries({
        desde: this.desde,
        hasta: this.hasta,
        areaId: this.areaId,
        tipoId: this.tipoId,
      }).filter(([, valor]) => !!valor),
    );
    await this.envio.ejecutar(async () => {
      this.datos.set(null);
      this.datos.set(await this.api.get<Indicadores>('/solicitudes/indicadores', consulta));
    });
  }

  protected grupos(d: Indicadores): { titulo: string; filas: Fila[] }[] {
    return [
      { titulo: 'Por tipo', filas: d.porTipo },
      { titulo: 'Por área', filas: d.porArea },
      { titulo: 'Por aprobador', filas: d.porAprobador },
    ];
  }

  protected horas(valor: number | null): string {
    return valor === null ? SIN_DATOS : `${valor} h`;
  }

  protected cumplimiento({ cumplimiento, enPlazo, medibles }: Indicador): string {
    return cumplimiento === null
      ? SIN_DATOS
      : `${Math.round(cumplimiento * 100)} % (${enPlazo} de ${medibles})`;
  }
}
