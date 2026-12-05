import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import type { Persona } from './empresa';

interface Area {
  id: string;
  nombre: string;
  padreId: string | null;
  jefeId: string | null;
  activa: boolean;
  version: number;
  nivel: number;
}

interface Edicion {
  id: string | null;
  nombre: string;
  padreId: string | null;
  jefeId: string | null;
  activa: boolean;
  version: number;
}

const nueva = (): Edicion => ({
  id: null,
  nombre: '',
  padreId: null,
  jefeId: null,
  activa: true,
  version: 1,
});

/** Organigrama (HU-012). */
@Component({
  selector: 'app-areas',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Áreas</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (area of areas(); track area.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="min-w-0 break-words" [style.padding-left.rem]="(area.nivel - 1) * 1">
            <strong>{{ area.nombre }}</strong>
            · Jefe: {{ nombre(area.jefeId) }}
            @if (!area.activa) {
              · Inactiva
            }
          </span>
          @if (acceso.puede('configuracion', 'editar')) {
            <button
              type="button"
              class="boton-secundario"
              [attr.aria-label]="'Editar ' + area.nombre"
              (click)="editar(area)"
            >
              Editar
            </button>
          }
        </li>
      } @empty {
        <li class="py-2">Todavía no hay áreas.</li>
      }
    </ul>

    @if (acceso.puede('configuracion', edicion.id ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-area">
        <h2 id="t-area" class="text-lg font-semibold">
          {{ edicion.id ? 'Editar área' : 'Nueva área' }}
        </h2>
        <app-mensajes [envio]="guardado" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
          </app-campo>
          <app-campo etiqueta="Depende de" [error]="guardado.errorDe('padreId')">
            <select class="campo" name="padre" [(ngModel)]="edicion.padreId">
              <option [ngValue]="null">Ninguna</option>
              @for (area of areas(); track area.id) {
                @if (area.id !== edicion.id) {
                  <option [ngValue]="area.id">{{ area.nombre }}</option>
                }
              }
            </select>
          </app-campo>
          <app-campo etiqueta="Jefe" [error]="guardado.errorDe('jefeId')">
            <select class="campo" name="jefe" [(ngModel)]="edicion.jefeId">
              <option [ngValue]="null">Sin jefe</option>
              @for (persona of personas(); track persona.id) {
                <option [ngValue]="persona.id">
                  {{ persona.nombres }} {{ persona.apellidos }}
                </option>
              }
            </select>
          </app-campo>
          <label class="flex min-h-11 items-center gap-2">
            <input type="checkbox" class="size-5" name="activa" [(ngModel)]="edicion.activa" />
            Activa
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
              Guardar
            </button>
            @if (edicion.id) {
              <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
            }
          </div>
        </form>
      </section>
    }
  `,
})
export class Areas {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly areas = signal<Area[]>([]);
  protected readonly personas = signal<Persona[]>([]);
  protected edicion = nueva();

  constructor() {
    void this.envio.ejecutar(async () => {
      this.personas.set(await this.api.todos<Persona>('/usuarios'));
      await this.cargar();
    });
  }

  private async cargar(): Promise<void> {
    this.areas.set(await this.api.get<Area[]>('/areas'));
  }

  protected nombre(id: string | null): string {
    const persona = this.personas().find((p) => p.id === id);
    return persona ? `${persona.nombres} ${persona.apellidos}` : 'sin asignar';
  }

  protected editar(area: Area): void {
    this.guardado.limpiar();
    this.edicion = { ...area };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nueva();
  }

  protected async guardar(): Promise<void> {
    const { id, version, nombre, padreId, jefeId, activa } = this.edicion;
    const datos = { nombre, padreId, jefeId, activa };
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/areas/${id}`, { ...datos, version });
      else await this.api.post('/areas', datos);
      this.edicion = nueva();
      await this.cargar();
    }, 'Área guardada.');
  }
}
