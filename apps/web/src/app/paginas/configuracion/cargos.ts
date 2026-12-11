import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

interface Cargo {
  id: string;
  nombre: string;
  superiorId: string | null;
  activo: boolean;
  version: number;
}

interface Edicion extends Omit<Cargo, 'id'> {
  id: string | null;
}

const nuevo = (): Edicion => ({
  id: null,
  nombre: '',
  superiorId: null,
  activo: true,
  version: 1,
});

/** Cargos (HU-084). */
@Component({
  selector: 'app-cargos',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Cargos</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (cargo of cargos(); track cargo.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="min-w-0 break-words">
            <strong>{{ cargo.nombre }}</strong>
            · Reporta a: {{ nombre(cargo.superiorId) }}
            @if (!cargo.activo) {
              · Inactivo
            }
          </span>
          @if (acceso.puede('configuracion', 'editar')) {
            <button
              type="button"
              class="boton-secundario"
              [attr.aria-label]="'Editar ' + cargo.nombre"
              (click)="editar(cargo)"
            >
              Editar
            </button>
          }
        </li>
      } @empty {
        <li class="py-2">Todavía no hay cargos.</li>
      }
    </ul>

    @if (acceso.puede('configuracion', edicion.id ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-cargo">
        <h2 id="t-cargo" class="text-lg font-semibold">
          {{ edicion.id ? 'Editar cargo' : 'Nuevo cargo' }}
        </h2>
        <app-mensajes [envio]="guardado" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
          </app-campo>
          <app-campo etiqueta="Reporta a" [error]="guardado.errorDe('superiorId')">
            <select class="campo" name="superior" [(ngModel)]="edicion.superiorId">
              <option [ngValue]="null">Ninguno</option>
              @for (cargo of cargos(); track cargo.id) {
                @if (cargo.id !== edicion.id) {
                  <option [ngValue]="cargo.id">{{ cargo.nombre }}</option>
                }
              }
            </select>
          </app-campo>
          <label class="flex min-h-11 items-center gap-2">
            <input type="checkbox" class="size-6" name="activo" [(ngModel)]="edicion.activo" />
            Activo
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
export class Cargos {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly cargos = signal<Cargo[]>([]);
  protected edicion = nuevo();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.cargos.set(await this.api.get<Cargo[]>('/cargos'));
  }

  protected nombre(id: string | null): string {
    return this.cargos().find((c) => c.id === id)?.nombre ?? 'nadie';
  }

  protected editar(cargo: Cargo): void {
    this.guardado.limpiar();
    this.edicion = { ...cargo };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nuevo();
  }

  protected async guardar(): Promise<void> {
    const { id, version, nombre, superiorId, activo } = this.edicion;
    const datos = { nombre, superiorId, activo };
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/cargos/${id}`, { ...datos, version });
      else await this.api.post('/cargos', datos);
      this.edicion = nuevo();
      await this.cargar();
    }, 'Cargo guardado.');
  }
}
