import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { dia } from '../gastos/modelos';
import type { Almacen, Producto } from '../inventario/modelos';
import type { Orden } from './modelos';

interface LineaRecibida {
  numero: number;
  descripcion: string;
  unidad: string;
  bien: boolean;
  porRecibir: string;
  cantidad: string;
  productoId: string;
}

/** Recepciones de una orden: registro y lo ya recibido (HU-027). */
@Component({
  selector: 'app-recepciones-orden',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <section class="tarjeta" aria-labelledby="t-recepciones">
      <h2 id="t-recepciones" class="text-lg font-semibold">Recepciones</h2>
      <ul class="divide-y divide-slate-200">
        @for (recepcion of orden().recepciones; track recepcion.id) {
          <li class="py-2 break-words">
            <p>
              <strong>{{ diaDe(recepcion.fecha) }}</strong> · {{ recepcion.registradoPor.nombre }}
            </p>
            <ul class="text-sm">
              @for (linea of recepcion.lineas; track linea.numero) {
                <li>
                  {{ descripcion(linea.numero) }}: {{ linea.cantidad }}
                  @if (linea.producto) {
                    · entró a {{ linea.almacen }} como {{ linea.producto }}
                  }
                </li>
              }
            </ul>
            @if (recepcion.observaciones) {
              <p class="text-sm whitespace-pre-wrap">{{ recepcion.observaciones }}</p>
            }
          </li>
        } @empty {
          <li class="py-2">Todavía no se ha recibido nada.</li>
        }
      </ul>

      @if (orden().acciones.recibir) {
        @if (!abierto()) {
          <button type="button" class="boton-secundario mt-2" (click)="abrir()">
            Registrar recepción
          </button>
          <app-mensajes [envio]="envio" />
        } @else {
          <form class="mt-3" (ngSubmit)="guardar()" novalidate>
            <div class="grid gap-3 sm:grid-cols-2">
              <app-campo
                etiqueta="Fecha de recepción"
                [obligatorio]="true"
                [error]="envio.errorDe('fecha')"
              >
                <input class="campo" type="date" name="fecha" [(ngModel)]="fecha" />
              </app-campo>
              @if (almacenes().length > 0) {
                <app-campo etiqueta="Almacén de destino">
                  <select class="campo" name="almacenId" [(ngModel)]="almacenId">
                    <option value="">No ingresa al inventario</option>
                    @for (almacen of almacenes(); track almacen.id) {
                      <option [value]="almacen.id">{{ almacen.nombre }}</option>
                    }
                  </select>
                </app-campo>
              }
            </div>
            @for (linea of lineas; track linea.numero; let i = $index) {
              <fieldset class="mt-3 rounded-md border border-slate-300 p-3">
                <legend class="px-1 font-medium break-words">{{ linea.descripcion }}</legend>
                <p class="text-sm text-slate-600">
                  {{ linea.porRecibir }} {{ linea.unidad }} por recibir
                </p>
                <div class="mt-2 grid gap-3 sm:grid-cols-2">
                  <app-campo [etiqueta]="'Cantidad recibida, línea ' + linea.numero">
                    <input
                      class="campo"
                      inputmode="decimal"
                      [name]="'cantidad-' + i"
                      [(ngModel)]="linea.cantidad"
                    />
                  </app-campo>
                  @if (linea.bien && almacenId) {
                    <app-campo [etiqueta]="'Producto del inventario, línea ' + linea.numero">
                      <select class="campo" [name]="'producto-' + i" [(ngModel)]="linea.productoId">
                        <option value="">No es inventariable</option>
                        @for (producto of productos(); track producto.id) {
                          <option [value]="producto.id">
                            {{ producto.sku }} · {{ producto.nombre }}
                          </option>
                        }
                      </select>
                    </app-campo>
                  }
                </div>
              </fieldset>
            }
            <app-campo class="mt-3" etiqueta="Observaciones de la recepción">
              <textarea
                class="campo"
                rows="2"
                maxlength="2000"
                name="observaciones"
                [(ngModel)]="observaciones"
              ></textarea>
            </app-campo>
            @if (envio.errorDe('lineas'); as mensaje) {
              <p class="mt-2 text-red-700">{{ mensaje }}</p>
            }
            <app-mensajes [envio]="envio" />
            <div class="mt-3 flex flex-wrap gap-2">
              <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
                Guardar recepción
              </button>
              <button type="button" class="boton-secundario" (click)="abierto.set(false)">
                Cancelar
              </button>
            </div>
          </form>
        }
      }
    </section>
  `,
})
export class RecepcionesDeOrden {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  readonly orden = input.required<Orden>();
  readonly registrada = output<void>();

  protected readonly envio = new Envio();
  protected readonly abierto = signal(false);
  protected readonly almacenes = signal<Almacen[]>([]);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly diaDe = dia;
  protected fecha = '';
  protected almacenId = '';
  protected observaciones = '';
  protected lineas: LineaRecibida[] = [];
  /** La misma clave para repetir un envío idéntico; otra si el contenido cambió. */
  private ultima = { contenido: '', clave: '' };

  protected descripcion(numero: number): string {
    return this.orden().lineas.find((l) => l.numero === numero)?.descripcion ?? '';
  }

  protected async abrir(): Promise<void> {
    this.fecha = new Date().toLocaleDateString('en-CA', {
      timeZone: this.acceso.empresa()?.zonaHoraria,
    });
    this.almacenId = this.observaciones = '';
    this.lineas = this.orden()
      .lineas.filter((l) => Number(l.porRecibir) > 0)
      .map((l) => ({
        numero: l.numero,
        descripcion: l.descripcion,
        unidad: l.unidad,
        bien: l.clase === 'bien',
        porRecibir: l.porRecibir,
        cantidad: l.porRecibir,
        productoId: '',
      }));
    await this.envio.ejecutar(async () => {
      if (this.acceso.puede('inventario') && this.lineas.some((l) => l.bien)) {
        const [almacenes, productos] = await Promise.all([
          this.api.get<Almacen[]>('/inventario/almacenes'),
          this.api.todos<Producto>('/inventario/productos'),
        ]);
        this.almacenes.set(almacenes.filter((a) => a.activo));
        this.productos.set(productos.filter((p) => p.activo));
      }
      this.abierto.set(true);
    });
  }

  protected async guardar(): Promise<void> {
    const cuerpo = {
      version: this.orden().version,
      fecha: this.fecha,
      observaciones: this.observaciones,
      // Una línea sin cantidad no se recibe.
      lineas: this.lineas
        .filter((l) => l.cantidad.trim() && Number(l.cantidad) !== 0)
        .map((l) => ({
          numero: l.numero,
          cantidad: l.cantidad.trim(),
          ...(this.almacenId && l.productoId
            ? { productoId: l.productoId, almacenId: this.almacenId }
            : {}),
        })),
    };
    const contenido = JSON.stringify(cuerpo);
    if (this.ultima.contenido !== contenido) {
      this.ultima = { contenido, clave: crypto.randomUUID() };
    }
    const hecho = await this.envio.ejecutar(() =>
      this.api.post(`/ordenes-compra/${this.orden().id}/recepciones`, cuerpo, this.ultima.clave),
    );
    if (!hecho) return;
    this.abierto.set(false);
    this.registrada.emit();
  }
}
