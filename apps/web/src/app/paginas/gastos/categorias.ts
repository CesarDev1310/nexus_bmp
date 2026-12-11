import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService, type Operacion } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import type { ElementoCatalogo } from './modelos';

type Edicion = Omit<ElementoCatalogo, 'id' | 'tipoId'> & { id: string | null; tipoId: string };

const nuevo = (): Edicion => ({
  id: null,
  clase: 'categoria',
  nombre: '',
  tipoId: '',
  activo: true,
  version: 1,
});

/** Catálogo de tipos y categorías de gasto (HU-031 CA1). */
@Component({
  selector: 'app-categorias-gasto',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/gastos">Volver a gastos</a></p>
    <h1 class="titulo mt-2">Categorías de gasto</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (tipo of tipos(); track tipo.id) {
        <li class="py-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="min-w-0 break-words">
              <strong>{{ tipo.nombre }}</strong>
              @if (!tipo.activo) {
                · Inactivo
              }
            </span>
            @if (puede('editar')) {
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Editar ' + tipo.nombre"
                (click)="editar(tipo)"
              >
                Editar
              </button>
            }
          </div>
          <ul class="ml-4">
            @for (categoria of categoriasDe(tipo.id); track categoria.id) {
              <li class="flex flex-wrap items-center justify-between gap-2 py-1">
                <span class="min-w-0 break-words">
                  {{ categoria.nombre }}
                  @if (!categoria.activo) {
                    · Inactiva
                  }
                </span>
                @if (puede('editar')) {
                  <button
                    type="button"
                    class="boton-secundario"
                    [attr.aria-label]="'Editar ' + categoria.nombre"
                    (click)="editar(categoria)"
                  >
                    Editar
                  </button>
                }
              </li>
            } @empty {
              <li class="py-1 text-sm text-slate-600">Sin categorías.</li>
            }
          </ul>
        </li>
      } @empty {
        <li class="py-2">Todavía no hay tipos de gasto.</li>
      }
    </ul>

    @if (puede(edicion.id ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-elemento">
        <h2 id="t-elemento" class="text-lg font-semibold">
          {{ edicion.id ? 'Editar' : 'Agregar' }}
        </h2>
        <app-mensajes [envio]="guardado" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Qué es">
            <select
              class="campo"
              name="clase"
              [disabled]="!!edicion.id"
              [(ngModel)]="edicion.clase"
            >
              <option value="categoria">Categoría</option>
              <option value="tipo">Tipo de gasto</option>
            </select>
          </app-campo>
          <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
          </app-campo>
          @if (edicion.clase === 'categoria') {
            <app-campo
              etiqueta="Tipo al que pertenece"
              [obligatorio]="true"
              [error]="guardado.errorDe('tipoId')"
            >
              <select class="campo" name="tipoId" [(ngModel)]="edicion.tipoId">
                <option value="">Seleccione</option>
                @for (tipo of tipos(); track tipo.id) {
                  <option [value]="tipo.id">{{ tipo.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          <label class="flex min-h-11 items-center gap-2 self-end">
            <input type="checkbox" class="size-6" name="activo" [(ngModel)]="edicion.activo" />
            Activo
          </label>
          <div class="flex flex-wrap gap-2 sm:col-span-2">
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
export class CategoriasDeGasto {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly elementos = signal<ElementoCatalogo[]>([]);
  protected edicion = nuevo();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  protected puede(operacion: Operacion): boolean {
    return (
      this.acceso.puede('configuracion', operacion) ||
      this.acceso.acceso()?.permisos[`gastos.${operacion}`] === 'empresa'
    );
  }

  protected tipos(): ElementoCatalogo[] {
    return this.elementos().filter((e) => e.clase === 'tipo');
  }

  protected categoriasDe(tipoId: string): ElementoCatalogo[] {
    return this.elementos().filter((e) => e.tipoId === tipoId);
  }

  private async cargar(): Promise<void> {
    this.elementos.set(await this.api.get<ElementoCatalogo[]>('/categorias-gasto'));
  }

  protected editar(elemento: ElementoCatalogo): void {
    this.guardado.limpiar();
    this.edicion = { ...elemento, tipoId: elemento.tipoId ?? '' };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nuevo();
  }

  protected async guardar(): Promise<void> {
    const { id, clase, nombre, tipoId, activo, version } = this.edicion;
    const datos = { nombre, activo, tipoId: clase === 'categoria' ? tipoId || null : null };
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/categorias-gasto/${id}`, { ...datos, version });
      else await this.api.post('/categorias-gasto', { ...datos, clase });
      this.edicion = nuevo();
      await this.cargar();
    }, 'Guardado.');
  }
}
