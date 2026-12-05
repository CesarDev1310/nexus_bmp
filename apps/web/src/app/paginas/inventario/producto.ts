import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { FormularioProducto } from './formulario-producto';
import {
  type Almacen,
  type Asiento,
  type Existencia,
  nombreTipo,
  type Producto,
  productoNuevo,
} from './modelos';

type Detalle = Producto & { existencias: Existencia[] };

/** Un producto: datos, mínimos por almacén y kardex (HU-028 y HU-029). */
@Component({
  selector: 'app-producto',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, Paginador, FormularioProducto],
  template: `
    <p><a routerLink="/inventario/productos">Volver a productos</a></p>
    <app-mensajes [envio]="envio" />

    @if (producto(); as actual) {
      <h1 class="titulo mt-2">{{ actual.nombre }}</h1>
      <p class="text-slate-600">{{ actual.sku }} · {{ actual.unidad }}</p>

      @if (acceso.puede('inventario', 'editar')) {
        <section class="tarjeta mt-3" aria-labelledby="t-datos">
          <h2 id="t-datos" class="text-lg font-semibold">Datos</h2>
          <app-mensajes [envio]="edicionEnvio" />
          <form class="mt-2" (ngSubmit)="guardar(actual)" novalidate>
            <app-formulario-producto [datos]="edicion" [envio]="edicionEnvio" />
            <button type="submit" class="boton-secundario mt-3" [disabled]="edicionEnvio.ocupado()">
              Guardar cambios
            </button>
          </form>
        </section>
      }

      <section class="tarjeta mt-4" aria-labelledby="t-stock">
        <h2 id="t-stock" class="text-lg font-semibold">Existencias</h2>
        <ul class="divide-y divide-slate-200">
          @for (fila of actual.existencias; track fila.almacenId) {
            <li class="py-2 break-words">
              {{ fila.almacen }}: <strong data-testid="existencia">{{ fila.cantidad }}</strong>
              {{ actual.unidad }}
              <span class="text-sm text-slate-600">
                · mínimo {{ fila.minimo ?? '—' }} · máximo {{ fila.maximo ?? '—' }}
              </span>
              @if (fila.bajoMinimo) {
                <span class="font-medium text-red-800">⚠ En el mínimo</span>
              }
            </li>
          } @empty {
            <li class="py-2">Todavía no hay existencias.</li>
          }
        </ul>

        @if (acceso.puede('inventario', 'editar')) {
          <h3 class="mt-3 font-semibold">Mínimo y máximo por almacén</h3>
          <app-mensajes [envio]="limitesEnvio" />
          <form class="mt-2 flex flex-wrap items-end gap-3" (ngSubmit)="fijar()" novalidate>
            <app-campo etiqueta="Almacén">
              <select class="campo" name="almacenId" [(ngModel)]="limites.almacenId">
                <option value="">Elija</option>
                @for (almacen of almacenes(); track almacen.id) {
                  <option [value]="almacen.id">{{ almacen.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="Mínimo" [error]="limitesEnvio.errorDe('minimo')">
              <input class="campo" name="minimo" inputmode="decimal" [(ngModel)]="limites.minimo" />
            </app-campo>
            <app-campo etiqueta="Máximo" [error]="limitesEnvio.errorDe('maximo')">
              <input class="campo" name="maximo" inputmode="decimal" [(ngModel)]="limites.maximo" />
            </app-campo>
            <button
              type="submit"
              class="boton-secundario"
              [disabled]="limitesEnvio.ocupado() || !limites.almacenId"
            >
              Guardar límites
            </button>
          </form>
        }
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-kardex">
        <h2 id="t-kardex" class="text-lg font-semibold">Kardex</h2>
        <app-mensajes [envio]="kardexEnvio" />
        @if (kardex(); as datos) {
          <div class="overflow-x-auto">
            <table class="tabla">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Movimiento</th>
                  <th scope="col">Almacén</th>
                  <th scope="col">Cantidad</th>
                  <th scope="col">Saldo</th>
                  <th scope="col">Motivo y responsable</th>
                </tr>
              </thead>
              <tbody>
                @for (asiento of datos.elementos; track asiento.id) {
                  <tr>
                    <td>{{ asiento.fecha | fecha }}</td>
                    <td>
                      {{ tipo(asiento.tipo) }}
                      @if (asiento.revierteId) {
                        <div class="text-slate-600">Reversión</div>
                      }
                      @if (asiento.revertido) {
                        <div class="text-slate-600">Revertido</div>
                      }
                    </td>
                    <td>
                      {{ asiento.almacen }}
                      @if (asiento.otroAlmacen) {
                        <div class="text-slate-600">con {{ asiento.otroAlmacen }}</div>
                      }
                    </td>
                    <td>{{ asiento.cantidad }}</td>
                    <td>{{ asiento.saldo }}</td>
                    <td>
                      {{ asiento.motivo }}
                      <div class="text-slate-600">{{ asiento.responsable }}</div>
                      @if (asiento.reversible && acceso.puede('inventario', 'editar')) {
                        <button type="button" class="boton-secundario" (click)="revertir(asiento)">
                          Revertir
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6">Sin movimientos.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginador
            [pagina]="datos.pagina"
            [total]="datos.total"
            [tamano]="datos.tamano"
            (cambiar)="verKardex($event)"
          />
        }
      </section>
    }
  `,
})
export class DetalleDeProducto {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly edicionEnvio = new Envio();
  protected readonly limitesEnvio = new Envio();
  protected readonly kardexEnvio = new Envio();
  protected readonly producto = signal<Detalle | null>(null);
  protected readonly almacenes = signal<Almacen[]>([]);
  protected readonly kardex = signal<Pagina<Asiento> | null>(null);
  protected readonly tipo = nombreTipo;
  protected edicion = productoNuevo();
  protected limites = { almacenId: '', minimo: '', maximo: '' };
  private id = '';

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parametros) => {
        this.id = parametros.get('id') ?? '';
        this.producto.set(null);
        void this.envio.ejecutar(async () => {
          this.almacenes.set(await this.api.get<Almacen[]>('/inventario/almacenes'));
          await this.cargar();
        });
      });
  }

  private async cargar(): Promise<void> {
    const actual = await this.api.get<Detalle>(`/inventario/productos/${this.id}`);
    const { sku, nombre, categoria, unidad, decimales, activo } = actual;
    this.edicion = { sku, nombre, categoria, unidad, decimales, activo };
    this.producto.set(actual);
    await this.cargarKardex(1);
  }

  private async cargarKardex(pagina: number): Promise<void> {
    this.kardex.set(
      await this.api.get<Pagina<Asiento>>('/inventario/movimientos', {
        productoId: this.id,
        pagina,
      }),
    );
  }

  protected async verKardex(pagina: number): Promise<void> {
    await this.kardexEnvio.ejecutar(() => this.cargarKardex(pagina));
  }

  protected async guardar(actual: Detalle): Promise<void> {
    await this.edicionEnvio.ejecutar(async () => {
      await this.api.put(`/inventario/productos/${this.id}`, {
        ...this.edicion,
        version: actual.version,
      });
      await this.cargar();
    }, 'Cambios guardados.');
  }

  protected async fijar(): Promise<void> {
    const { almacenId, minimo, maximo } = this.limites;
    await this.limitesEnvio.ejecutar(async () => {
      await this.api.put(`/inventario/productos/${this.id}/limites/${almacenId}`, {
        minimo: minimo.trim() || null,
        maximo: maximo.trim() || null,
      });
      await this.cargar();
    }, 'Límites guardados.');
  }

  protected async revertir(asiento: Asiento): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Revertir el movimiento',
      texto: 'Se registrará el movimiento inverso. El original se conserva.',
      accion: 'Revertir',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (!respuesta) return;
    await this.kardexEnvio.ejecutar(async () => {
      await this.api.post(`/inventario/movimientos/${asiento.id}/revertir`, {
        motivo: respuesta.motivo.slice(0, 500),
      });
      await this.cargar();
    }, 'Movimiento revertido.');
  }
}
