import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import type { Almacen } from './modelos';
import { NavegacionInventario } from './navegacion';

const almacenNuevo = () => ({ codigo: '', nombre: '', ubicaciones: '', activo: true });

/** Almacenes y sus ubicaciones (HU-028). */
@Component({
  selector: 'app-almacenes',
  imports: [FormsModule, Campo, Mensajes, NavegacionInventario],
  template: `
    <h1 class="titulo">Almacenes</h1>
    <app-navegacion-inventario />
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('inventario', editando() ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-almacen">
        <h2 id="t-almacen" class="text-lg font-semibold">
          {{ editando() ? 'Editar almacén' : 'Nuevo almacén' }}
        </h2>
        <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Código" [obligatorio]="true" [error]="envio.errorDe('codigo')">
            <input class="campo" name="codigo" maxlength="20" [(ngModel)]="datos.codigo" />
          </app-campo>
          <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="envio.errorDe('nombre')">
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="datos.nombre" />
          </app-campo>
          <app-campo
            class="sm:col-span-2"
            etiqueta="Ubicaciones"
            ayuda="Una por línea."
            [error]="envio.errorDe('ubicaciones')"
          >
            <textarea
              class="campo"
              rows="3"
              name="ubicaciones"
              [(ngModel)]="datos.ubicaciones"
            ></textarea>
          </app-campo>
          <div>
            <label class="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="activo" [(ngModel)]="datos.activo" />
              Activo
            </label>
            @if (envio.errorDe('activo'); as error) {
              <p class="text-sm text-red-700">{{ error }}</p>
            }
          </div>
          <div class="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
              {{ editando() ? 'Guardar cambios' : 'Crear almacén' }}
            </button>
            @if (editando()) {
              <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
            }
          </div>
        </form>
      </section>
    }

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (almacen of almacenes(); track almacen.id) {
        <li class="flex flex-wrap items-start justify-between gap-3 py-2">
          <div class="min-w-0 break-words">
            <p class="font-semibold">
              {{ almacen.nombre }}
              <span class="font-normal text-slate-600">· {{ almacen.codigo }}</span>
              @if (!almacen.activo) {
                <span class="font-normal text-slate-600">· Inactivo</span>
              }
            </p>
            <p class="text-sm text-slate-600">
              {{ almacen.ubicaciones.join(', ') || 'Sin ubicaciones' }}
            </p>
          </div>
          @if (acceso.puede('inventario', 'editar')) {
            <button type="button" class="boton-secundario" (click)="editar(almacen)">
              Editar<span class="sr-only"> {{ almacen.nombre }}</span>
            </button>
          }
        </li>
      } @empty {
        <li>Todavía no hay almacenes.</li>
      }
    </ul>
  `,
})
export class Almacenes {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly almacenes = signal<Almacen[]>([]);
  protected readonly editando = signal<Almacen | null>(null);
  protected datos = almacenNuevo();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.almacenes.set(await this.api.get<Almacen[]>('/inventario/almacenes'));
  }

  protected editar(almacen: Almacen): void {
    this.envio.limpiar();
    this.editando.set(almacen);
    const { codigo, nombre, ubicaciones, activo } = almacen;
    this.datos = { codigo, nombre, ubicaciones: ubicaciones.join('\n'), activo };
  }

  protected descartar(): void {
    this.editando.set(null);
    this.datos = almacenNuevo();
    this.envio.limpiar();
  }

  protected async guardar(): Promise<void> {
    const actual = this.editando();
    const cuerpo = {
      ...this.datos,
      ubicaciones: this.datos.ubicaciones
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean),
    };
    await this.envio.ejecutar(
      async () => {
        if (actual) {
          await this.api.put(`/inventario/almacenes/${actual.id}`, {
            ...cuerpo,
            version: actual.version,
          });
        } else {
          await this.api.post('/inventario/almacenes', cuerpo);
        }
        this.editando.set(null);
        this.datos = almacenNuevo();
        await this.cargar();
      },
      actual ? 'Almacén actualizado.' : 'Almacén creado.',
    );
  }
}
