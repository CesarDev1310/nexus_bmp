import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { ESTADOS_ORDEN, type Orden } from './modelos';

@Component({
  selector: 'app-ordenes',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Órdenes de compra</h1>
    <app-mensajes [envio]="envio" />
    @if (puedeCrear()) {
      <p class="mt-3"><a routerLink="nueva" class="boton-primario">Nueva orden</a></p>
    }

    <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="cargar(1)" role="search">
      <app-campo class="grow" etiqueta="Buscar por código o proveedor">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="buscar" />
      </app-campo>
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="estado">
          <option value="">Todos</option>
          @for (opcion of estados; track opcion) {
            <option [value]="opcion">{{ opcion }}</option>
          }
        </select>
      </app-campo>
      <button type="submit" class="boton-secundario">Filtrar</button>
    </form>

    @if (lista(); as datos) {
      <ul class="tarjeta mt-4 divide-y divide-slate-200">
        @for (orden of datos.elementos; track orden.id) {
          <li class="py-2 break-words">
            <a [routerLink]="orden.id">{{ orden.codigo }}</a>
            · {{ orden.proveedor.nombre }} · {{ orden.moneda }} {{ orden.total }} ·
            <strong>{{ orden.estado }}</strong>
            · {{ orden.fechaCreacion | fecha: false }}
          </li>
        } @empty {
          <li class="py-2">No hay órdenes.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Ordenes {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Orden> | null>(null);
  protected readonly estados = ESTADOS_ORDEN;
  protected buscar = '';
  protected estado = '';

  constructor() {
    void this.cargar(1);
  }

  protected puedeCrear(): boolean {
    return this.acceso.acceso()?.permisos['compras.crear'] === 'empresa';
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<Orden>>('/ordenes-compra', {
          pagina,
          buscar: this.buscar,
          estado: this.estado,
        }),
      ),
    );
  }
}
