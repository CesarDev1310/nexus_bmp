import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import {
  type Almacen,
  type Existencia,
  type Producto,
  TIPOS_MOVIMIENTO,
  type TipoMovimiento,
} from './modelos';
import { NavegacionInventario } from './navegacion';

const movimientoNuevo = () => ({
  tipo: 'entrada' as TipoMovimiento,
  productoId: '',
  almacenId: '',
  destinoId: '',
  sentido: 'aumenta',
  cantidad: '',
  motivo: '',
});

/** Existencias por producto y almacén, y registro de movimientos (HU-029). */
@Component({
  selector: 'app-existencias',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Paginador, NavegacionInventario],
  template: `
    <h1 class="titulo">Inventario</h1>
    <app-navegacion-inventario />
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('inventario', 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-movimiento">
        <h2 id="t-movimiento" class="text-lg font-semibold">Registrar movimiento</h2>
        <app-mensajes [envio]="alta" />
        <form class="mt-2 grid gap-3 sm:grid-cols-3" (ngSubmit)="registrar()" novalidate>
          <app-campo etiqueta="Tipo" [obligatorio]="true" [error]="alta.errorDe('tipo')">
            <select class="campo" name="tipo" [(ngModel)]="nuevo.tipo">
              @for (tipo of tipos; track tipo[0]) {
                <option [value]="tipo[0]">{{ tipo[1] }}</option>
              }
            </select>
          </app-campo>
          <app-campo etiqueta="Producto" [obligatorio]="true" [error]="alta.errorDe('productoId')">
            <select class="campo" name="productoId" [(ngModel)]="nuevo.productoId">
              <option value="">Elija</option>
              @for (producto of productos(); track producto.id) {
                <option [value]="producto.id">{{ producto.sku }} · {{ producto.nombre }}</option>
              }
            </select>
          </app-campo>
          <app-campo
            [etiqueta]="nuevo.tipo === 'transferencia' ? 'Almacén de origen' : 'Almacén'"
            [obligatorio]="true"
            [error]="alta.errorDe('almacenId')"
          >
            <select class="campo" name="almacenId" [(ngModel)]="nuevo.almacenId">
              <option value="">Elija</option>
              @for (almacen of almacenes(); track almacen.id) {
                <option [value]="almacen.id">{{ almacen.nombre }}</option>
              }
            </select>
          </app-campo>
          @if (nuevo.tipo === 'transferencia') {
            <app-campo
              etiqueta="Almacén de destino"
              [obligatorio]="true"
              [error]="alta.errorDe('destinoId')"
            >
              <select class="campo" name="destinoId" [(ngModel)]="nuevo.destinoId">
                <option value="">Elija</option>
                @for (almacen of almacenes(); track almacen.id) {
                  <option [value]="almacen.id">{{ almacen.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          @if (nuevo.tipo === 'ajuste') {
            <app-campo etiqueta="El ajuste" [error]="alta.errorDe('sentido')">
              <select class="campo" name="sentido" [(ngModel)]="nuevo.sentido">
                <option value="aumenta">Aumenta</option>
                <option value="disminuye">Disminuye</option>
              </select>
            </app-campo>
          }
          <app-campo etiqueta="Cantidad" [obligatorio]="true" [error]="alta.errorDe('cantidad')">
            <input
              class="campo"
              name="cantidad"
              inputmode="decimal"
              maxlength="20"
              [(ngModel)]="nuevo.cantidad"
            />
          </app-campo>
          <app-campo
            class="sm:col-span-2"
            etiqueta="Motivo"
            [obligatorio]="true"
            [error]="alta.errorDe('motivo')"
          >
            <input class="campo" name="motivo" maxlength="500" [(ngModel)]="nuevo.motivo" />
          </app-campo>
          <div class="sm:col-span-3">
            <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
              Registrar
            </button>
          </div>
        </form>
      </section>
    }

    <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="ir(1)" role="search">
      <app-campo etiqueta="Buscar por SKU o nombre">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="filtro.buscar" />
      </app-campo>
      <app-campo etiqueta="Almacén a consultar">
        <select class="campo" name="filtroAlmacen" [(ngModel)]="filtro.almacenId">
          <option value="">Todos</option>
          @for (almacen of almacenes(); track almacen.id) {
            <option [value]="almacen.id">{{ almacen.nombre }}</option>
          }
        </select>
      </app-campo>
      <label class="flex min-h-11 items-center gap-2">
        <input type="checkbox" name="bajoMinimo" [(ngModel)]="filtro.bajoMinimo" />
        Solo en el mínimo
      </label>
      <button type="submit" class="boton-secundario">Filtrar</button>
    </form>

    @if (lista(); as datos) {
      <div class="tarjeta mt-3 overflow-x-auto">
        <table class="tabla">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col">Almacén</th>
              <th scope="col">Existencias</th>
              <th scope="col">Mínimo / máximo</th>
            </tr>
          </thead>
          <tbody>
            @for (fila of datos.elementos; track fila.productoId + fila.almacenId) {
              <tr>
                <td>
                  <a [routerLink]="['/inventario/productos', fila.productoId]">
                    {{ fila.producto }}
                  </a>
                  <div class="text-slate-600">{{ fila.sku }}</div>
                </td>
                <td>{{ fila.almacen }}</td>
                <td>
                  <strong>{{ fila.cantidad }}</strong> {{ fila.unidad }}
                  @if (fila.bajoMinimo) {
                    <div class="font-medium text-red-800">⚠ En el mínimo</div>
                  }
                </td>
                <td>{{ fila.minimo ?? '—' }} / {{ fila.maximo ?? '—' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4">No hay existencias con ese criterio.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-paginador
        [pagina]="datos.pagina"
        [total]="datos.total"
        [tamano]="datos.tamano"
        (cambiar)="ir($event)"
      />
    }
  `,
})
export class Existencias {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Existencia> | null>(null);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly almacenes = signal<Almacen[]>([]);
  protected readonly tipos = Object.entries(TIPOS_MOVIMIENTO);
  protected nuevo = movimientoNuevo();
  protected filtro = { buscar: '', almacenId: '', bajoMinimo: false };
  /** Una por intento: repetir el envío tras un corte no duplica el movimiento. */
  private clave = crypto.randomUUID();

  constructor() {
    this.filtro.bajoMinimo =
      inject(ActivatedRoute).snapshot.queryParamMap.get('bajoMinimo') === 'true';
    void this.envio.ejecutar(async () => {
      const [almacenes, productos] = await Promise.all([
        this.api.get<Almacen[]>('/inventario/almacenes'),
        this.api.todos<Producto>('/inventario/productos', { activo: true }),
      ]);
      this.almacenes.set(almacenes.filter((a) => a.activo));
      this.productos.set(productos);
      await this.cargar(1);
    });
  }

  protected async ir(pagina: number): Promise<void> {
    await this.envio.ejecutar(() => this.cargar(pagina));
  }

  private async cargar(pagina: number): Promise<void> {
    const { buscar, almacenId, bajoMinimo } = this.filtro;
    this.lista.set(
      await this.api.get<Pagina<Existencia>>('/inventario/existencias', {
        pagina,
        buscar: buscar.trim(),
        almacenId,
        bajoMinimo: bajoMinimo || null,
      }),
    );
  }

  protected async registrar(): Promise<void> {
    const { destinoId, sentido, ...comunes } = this.nuevo;
    const cuerpo = {
      ...comunes,
      destinoId: comunes.tipo === 'transferencia' ? destinoId || null : null,
      sentido: comunes.tipo === 'ajuste' ? sentido : null,
    };
    await this.alta.ejecutar(async () => {
      await this.api.post('/inventario/movimientos', cuerpo, this.clave);
      this.clave = crypto.randomUUID();
      this.nuevo = movimientoNuevo();
      await this.cargar(1);
    }, 'Movimiento registrado.');
  }
}
