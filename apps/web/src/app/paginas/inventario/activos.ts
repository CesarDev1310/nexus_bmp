import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import type { Activo } from './modelos';

const activoNuevo = () => ({ codigo: '', descripcion: '', serie: '', ubicacion: '' });

/** Activos de la empresa (HU-030). */
@Component({
  selector: 'app-activos',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Activos</h1>
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('inventario', 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-nuevo">
        <h2 id="t-nuevo" class="text-lg font-semibold">Nuevo activo</h2>
        <app-mensajes [envio]="alta" />
        <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="crear()" novalidate>
          <app-campo etiqueta="Código" [obligatorio]="true" [error]="alta.errorDe('codigo')">
            <input class="campo" name="codigo" maxlength="40" [(ngModel)]="nuevo.codigo" />
          </app-campo>
          <app-campo
            etiqueta="Descripción"
            [obligatorio]="true"
            [error]="alta.errorDe('descripcion')"
          >
            <input
              class="campo"
              name="descripcion"
              maxlength="150"
              [(ngModel)]="nuevo.descripcion"
            />
          </app-campo>
          <app-campo etiqueta="Serie" [error]="alta.errorDe('serie')">
            <input class="campo" name="serie" maxlength="150" [(ngModel)]="nuevo.serie" />
          </app-campo>
          <app-campo etiqueta="Ubicación" [error]="alta.errorDe('ubicacion')">
            <input class="campo" name="ubicacion" maxlength="150" [(ngModel)]="nuevo.ubicacion" />
          </app-campo>
          <div class="sm:col-span-2">
            <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
              Registrar activo
            </button>
          </div>
        </form>
      </section>
    }

    <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="ir(1)" role="search">
      <app-campo etiqueta="Buscar por código, descripción o serie">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="filtro.buscar" />
      </app-campo>
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="filtro.estado">
          <option value="">Todos</option>
          @for (estado of estados; track estado) {
            <option [value]="estado">{{ estado }}</option>
          }
        </select>
      </app-campo>
      <button type="submit" class="boton-secundario">Filtrar</button>
    </form>

    @if (lista(); as datos) {
      <ul class="tarjeta mt-3 divide-y divide-slate-200">
        @for (activo of datos.elementos; track activo.id) {
          <li class="py-2 break-words">
            <a [routerLink]="activo.id">{{ activo.codigo }} · {{ activo.descripcion }}</a>
            <p class="text-sm text-slate-600">
              {{ activo.estado }} · {{ activo.responsable?.nombre ?? 'Sin responsable' }}
            </p>
          </li>
        } @empty {
          <li>No hay activos.</li>
        }
      </ul>
      <app-paginador
        [pagina]="datos.pagina"
        [total]="datos.total"
        [tamano]="datos.tamano"
        (cambiar)="ir($event)"
      />
    }
  `,
})
export class Activos {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Activo> | null>(null);
  protected readonly estados = ['Disponible', 'Asignado', 'En mantenimiento', 'Dado de baja'];
  protected nuevo = activoNuevo();
  protected filtro = { buscar: '', estado: '' };

  constructor() {
    void this.ir(1);
  }

  protected async ir(pagina: number): Promise<void> {
    await this.envio.ejecutar(() => this.cargar(pagina));
  }

  private async cargar(pagina: number): Promise<void> {
    this.lista.set(
      await this.api.get<Pagina<Activo>>('/activos', {
        pagina,
        buscar: this.filtro.buscar.trim(),
        estado: this.filtro.estado,
      }),
    );
  }

  protected async crear(): Promise<void> {
    await this.alta.ejecutar(async () => {
      await this.api.post('/activos', this.nuevo);
      this.nuevo = activoNuevo();
      await this.cargar(1);
    }, 'Activo registrado.');
  }
}
