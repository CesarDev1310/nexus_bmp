import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

interface Feriado {
  fecha: string;
  nombre: string;
}

interface CalendarioLaboral {
  version: number;
  zonaHoraria: string;
  diasLaborables: number[];
  feriados: Feriado[];
}

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Días laborables y feriados de la empresa (HU-078). */
@Component({
  selector: 'app-calendario',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Calendario laboral</h1>
    <app-mensajes [envio]="envio" />

    @if (datos(); as calendario) {
      <p class="mt-1 text-sm text-slate-600">
        Los plazos en días hábiles se cuentan en la zona {{ calendario.zonaHoraria }}.
      </p>
      <form class="mt-4" (ngSubmit)="guardar()" novalidate>
        <fieldset class="tarjeta">
          <legend class="px-1 font-semibold">Días laborables</legend>
          <div class="flex flex-wrap gap-x-4">
            @for (dia of dias; track dia; let i = $index) {
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  class="size-5"
                  [checked]="calendario.diasLaborables.includes(i + 1)"
                  (change)="alternar(calendario, i + 1)"
                />
                {{ dia }}
              </label>
            }
          </div>
          @if (envio.errorDe('diasLaborables'); as mensaje) {
            <p class="text-red-700">{{ mensaje }}</p>
          }
        </fieldset>

        <section class="tarjeta mt-4" aria-labelledby="t-feriados">
          <h2 id="t-feriados" class="text-lg font-semibold">Feriados</h2>
          @for (feriado of calendario.feriados; track feriado; let i = $index) {
            <div class="mt-3 flex flex-wrap items-end gap-3">
              <app-campo [etiqueta]="'Fecha del feriado ' + (i + 1)">
                <input
                  class="campo"
                  type="date"
                  [ngModelOptions]="{ standalone: true }"
                  [(ngModel)]="feriado.fecha"
                />
              </app-campo>
              <app-campo class="grow" [etiqueta]="'Nombre del feriado ' + (i + 1)">
                <input
                  class="campo"
                  maxlength="150"
                  [ngModelOptions]="{ standalone: true }"
                  [(ngModel)]="feriado.nombre"
                />
              </app-campo>
              <button
                type="button"
                class="boton-peligro"
                [attr.aria-label]="'Quitar el feriado ' + (i + 1)"
                (click)="calendario.feriados.splice(i, 1)"
              >
                Quitar
              </button>
            </div>
          } @empty {
            <p class="mt-2">No hay feriados registrados.</p>
          }
          @if (envio.errorDe('feriados'); as mensaje) {
            <p class="mt-2 text-red-700">{{ mensaje }}</p>
          }
          <button
            type="button"
            class="boton-secundario mt-3"
            (click)="calendario.feriados.push({ fecha: '', nombre: '' })"
          >
            Agregar feriado
          </button>
        </section>

        @if (acceso.puede('configuracion', 'editar')) {
          <button type="submit" class="boton-primario mt-4" [disabled]="envio.ocupado()">
            Guardar calendario
          </button>
        }
      </form>
    }
  `,
})
export class Calendario {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly dias = DIAS;
  protected readonly envio = new Envio();
  protected readonly datos = signal<CalendarioLaboral | null>(null);

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.datos.set(await this.api.get<CalendarioLaboral>('/empresa/calendario'));
  }

  protected alternar(calendario: CalendarioLaboral, dia: number): void {
    const dias = calendario.diasLaborables;
    calendario.diasLaborables = dias.includes(dia) ? dias.filter((d) => d !== dia) : [...dias, dia];
  }

  protected async guardar(): Promise<void> {
    const calendario = this.datos();
    if (!calendario) return;
    await this.envio.ejecutar(async () => {
      await this.api.put('/empresa/calendario', {
        version: calendario.version,
        diasLaborables: calendario.diasLaborables,
        feriados: calendario.feriados,
      });
      await this.cargar();
    }, 'Calendario guardado.');
  }
}
