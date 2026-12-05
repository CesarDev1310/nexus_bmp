import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { FormularioProducto } from './formulario-producto';
import { type Producto, productoNuevo } from './modelos';
import { NavegacionInventario } from './navegacion';

/** Catálogo de productos (HU-028). */
@Component({
  selector: 'app-productos',
  imports: [
    FormsModule,
    RouterLink,
    Campo,
    Mensajes,
    Paginador,
    NavegacionInventario,
    FormularioProducto,
  ],
  template: `
    <h1 class="titulo">Productos</h1>
    <app-navegacion-inventario />
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('inventario', 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-nuevo">
        <h2 id="t-nuevo" class="text-lg font-semibold">Nuevo producto</h2>
        <app-mensajes [envio]="alta" />
        <form class="mt-2" (ngSubmit)="crear()" novalidate>
          <app-formulario-producto [datos]="nuevo" [envio]="alta" />
          <button type="submit" class="boton-primario mt-3" [disabled]="alta.ocupado()">
            Crear producto
          </button>
        </form>
      </section>
    }

    <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="ir(1)" role="search">
      <app-campo etiqueta="Buscar por SKU o nombre">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="buscar" />
      </app-campo>
      <button type="submit" class="boton-secundario">Buscar</button>
    </form>

    @if (lista(); as datos) {
      <ul class="tarjeta mt-3 divide-y divide-slate-200">
        @for (producto of datos.elementos; track producto.id) {
          <li class="py-2 break-words">
            <a [routerLink]="producto.id">{{ producto.nombre }}</a>
            <span class="text-sm text-slate-600">
              · {{ producto.sku }} · {{ producto.categoria || 'Sin categoría' }} ·
              {{ producto.unidad }}
              @if (!producto.activo) {
                · Inactivo
              }
            </span>
          </li>
        } @empty {
          <li>No hay productos.</li>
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
export class Productos {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Producto> | null>(null);
  protected nuevo = productoNuevo();
  protected buscar = '';

  constructor() {
    void this.ir(1);
  }

  protected async ir(pagina: number): Promise<void> {
    await this.envio.ejecutar(() => this.cargar(pagina));
  }

  private async cargar(pagina: number): Promise<void> {
    this.lista.set(
      await this.api.get<Pagina<Producto>>('/inventario/productos', {
        pagina,
        buscar: this.buscar.trim(),
      }),
    );
  }

  protected async crear(): Promise<void> {
    await this.alta.ejecutar(async () => {
      await this.api.post('/inventario/productos', this.nuevo);
      this.nuevo = productoNuevo();
      await this.cargar(1);
    }, 'Producto creado.');
  }
}
