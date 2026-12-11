import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Campo } from '../../ui/campo';
import { LineasCompra } from '../compras/lineas';
import type { CentroCosto, LineaEdicion } from '../compras/modelos';
import type { OpcionesGasto } from '../gastos/modelos';
import { SeleccionGastos } from '../gastos/rendicion';
import { totalDe } from '../compras/montos';
import type { CampoFormulario, Importe } from './modelos';
import { type Edicion, esTotalDeGastos, esTotalDeLineas } from './valores';

/** Controles de un formulario definido por el tipo de solicitud (HU-017). */
@Component({
  selector: 'app-campos-solicitud',
  imports: [FormsModule, Campo, LineasCompra, SeleccionGastos],
  host: {
    class: 'grid gap-4 sm:grid-cols-2',
    '(input)': 'cambio.emit()',
    '(change)': 'cambio.emit()',
  },
  template: `
    @for (campo of campos(); track campo.id) {
      @switch (campo.tipo) {
        @case ('lineas') {
          <div class="sm:col-span-2">
            <p class="mb-2 font-medium">{{ campo.etiqueta }}</p>
            <app-lineas-compra [lineas]="lineas(campo)" (cambio)="cambio.emit()" />
            @if (error()?.campo === campo.id) {
              <p class="mt-1 text-sm text-red-700">{{ error()?.mensaje }}</p>
            }
          </div>
        }
        @case ('gastos') {
          <fieldset class="sm:col-span-2">
            <legend class="mb-2 font-medium">{{ campo.etiqueta }}</legend>
            <app-seleccion-gastos
              [rendicionId]="solicitudId()"
              [seleccion]="gastosElegidos(campo)"
              (cambio)="elegirGastos(campo, $event)"
            />
            @if (error()?.campo === campo.id) {
              <p class="mt-1 text-sm text-red-700">{{ error()?.mensaje }}</p>
            }
          </fieldset>
        }
        @case ('casilla') {
          <div>
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                class="size-6"
                [ngModel]="valores()[campo.id]"
                (ngModelChange)="valores()[campo.id] = $event"
                [attr.aria-invalid]="error()?.campo === campo.id"
              />
              <span>
                {{ campo.etiqueta }}
                @if (campo.obligatorio) {
                  <span aria-hidden="true">*</span>
                }
              </span>
            </label>
            @if (error()?.campo === campo.id) {
              <p class="text-sm text-red-700">{{ error()?.mensaje }}</p>
            }
          </div>
        }
        @case ('importe') {
          @if (!sumaGastos(campo)) {
            <fieldset class="grid gap-3 sm:col-span-2 sm:grid-cols-3">
              @if (calculado(campo)) {
                <p class="self-end py-2">
                  {{ campo.etiqueta }}:
                  <strong data-testid="total-compra">{{ total() }}</strong>
                </p>
              } @else {
                <app-campo
                  [etiqueta]="campo.etiqueta"
                  [obligatorio]="campo.obligatorio"
                  [ayuda]="campo.ayuda"
                  [error]="errorDe(campo)"
                >
                  <input
                    class="campo"
                    inputmode="decimal"
                    maxlength="20"
                    [ngModel]="importe(campo).monto"
                    (ngModelChange)="importe(campo).monto = $event"
                  />
                </app-campo>
              }
              <app-campo [etiqueta]="'Moneda de ' + campo.etiqueta">
                <input
                  class="campo uppercase"
                  maxlength="3"
                  [ngModel]="importe(campo).moneda"
                  (ngModelChange)="importe(campo).moneda = $event"
                />
              </app-campo>
              @if (importe(campo).moneda.toUpperCase() !== monedaBase()) {
                <app-campo
                  [etiqueta]="'Tipo de cambio de ' + campo.etiqueta"
                  [obligatorio]="true"
                  [ayuda]="monedaBase() + ' por unidad.'"
                >
                  <input
                    class="campo"
                    inputmode="decimal"
                    maxlength="20"
                    [ngModel]="importe(campo).tipoCambio"
                    (ngModelChange)="importe(campo).tipoCambio = $event"
                  />
                </app-campo>
              }
            </fieldset>
          }
        }
        @default {
          <app-campo
            [class.sm:col-span-2]="campo.tipo === 'texto_largo'"
            [etiqueta]="campo.etiqueta"
            [obligatorio]="campo.obligatorio"
            [ayuda]="campo.ayuda"
            [error]="errorDe(campo)"
          >
            @switch (campo.tipo) {
              @case ('texto_largo') {
                <textarea
                  class="campo"
                  rows="4"
                  maxlength="2000"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                ></textarea>
              }
              @case ('centro_costo') {
                <select
                  class="campo"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                >
                  <option value="">Seleccione</option>
                  @for (centro of centrosElegibles(campo); track centro.id) {
                    <option [value]="centro.id">{{ centro.codigo }} · {{ centro.nombre }}</option>
                  }
                </select>
              }
              @case ('categoria_gasto') {
                <select
                  class="campo"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                >
                  <option value="">Seleccione</option>
                  @for (categoria of gasto()?.categorias; track categoria.id) {
                    <option [value]="categoria.id">
                      {{ categoria.tipo }} · {{ categoria.nombre }}
                    </option>
                  }
                  @if (yaNoVigente(campo, gasto()?.categorias)) {
                    <option [value]="valores()[campo.id]">La que tenía (ya no vigente)</option>
                  }
                </select>
              }
              @case ('area') {
                <select
                  class="campo"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                >
                  <option value="">Seleccione</option>
                  @for (area of gasto()?.areas; track area.id) {
                    <option [value]="area.id">{{ area.nombre }}</option>
                  }
                  @if (yaNoVigente(campo, gasto()?.areas)) {
                    <option [value]="valores()[campo.id]">La que tenía (ya no vigente)</option>
                  }
                </select>
              }
              @case ('lista') {
                <select
                  class="campo"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                >
                  <option value="">Seleccione</option>
                  @for (opcion of campo.opciones; track opcion) {
                    <option [value]="opcion">{{ opcion }}</option>
                  }
                </select>
              }
              @default {
                <input
                  class="campo"
                  [type]="campo.tipo === 'fecha' ? 'date' : 'text'"
                  [attr.inputmode]="campo.tipo === 'numero' ? 'decimal' : null"
                  [attr.maxlength]="campo.tipo === 'texto' ? 150 : null"
                  [ngModel]="valores()[campo.id]"
                  (ngModelChange)="valores()[campo.id] = $event"
                />
              }
            }
          </app-campo>
        }
      }
    }
  `,
})
export class CamposSolicitud {
  readonly campos = input.required<CampoFormulario[]>();
  /** Se modifica en el sitio. */
  readonly valores = input.required<Edicion>();
  readonly monedaBase = input.required<string>();
  readonly error = input<{ campo: string | null; mensaje: string } | null>(null);
  readonly solicitudId = input<string>();
  readonly cambio = output<void>();

  private readonly api = inject(Api);
  private readonly centros = signal<CentroCosto[]>([]);
  protected readonly gasto = signal<OpcionesGasto | null>(null);

  constructor() {
    effect(() => {
      if (!this.campos().some((c) => c.tipo === 'categoria_gasto')) return;
      untracked(() => {
        void this.api
          .get<OpcionesGasto>('/gastos/opciones')
          .then((opciones) => this.gasto.set(opciones))
          .catch(() => undefined);
      });
    });
    effect(() => {
      if (!this.campos().some((c) => c.tipo === 'centro_costo')) return;
      untracked(() => {
        void this.api
          .get<CentroCosto[]>('/centros-costo')
          .then((lista) => this.centros.set(lista))
          .catch(() => undefined);
      });
    });
  }

  /** Los activos, más el que la solicitud ya tenía aunque esté inactivo. */
  protected centrosElegibles(campo: CampoFormulario): CentroCosto[] {
    return this.centros().filter((c) => c.activo || c.id === this.valores()[campo.id]);
  }

  protected yaNoVigente(campo: CampoFormulario, vigentes?: { id: string }[]): boolean {
    const valor = this.valores()[campo.id];
    return !!valor && !!vigentes && !vigentes.some((v) => v.id === valor);
  }

  protected lineas(campo: CampoFormulario): LineaEdicion[] {
    return this.valores()[campo.id] as LineaEdicion[];
  }

  protected gastosElegidos(campo: CampoFormulario): string[] {
    return this.valores()[campo.id] as string[];
  }

  protected elegirGastos(campo: CampoFormulario, elegidos: string[]): void {
    this.valores()[campo.id] = elegidos;
    this.cambio.emit();
  }

  /** En una rendición el total lo muestra la selección de gastos. */
  protected sumaGastos(campo: CampoFormulario): boolean {
    return esTotalDeGastos(this.campos(), campo);
  }

  protected calculado(campo: CampoFormulario): boolean {
    return esTotalDeLineas(this.campos(), campo);
  }

  protected total(): string {
    const campo = this.campos().find((c) => c.tipo === 'lineas');
    return totalDe(campo ? this.lineas(campo) : []);
  }

  protected importe(campo: CampoFormulario): Importe {
    return this.valores()[campo.id] as Importe;
  }

  protected errorDe(campo: CampoFormulario): string | null {
    const error = this.error();
    return error?.campo === campo.id ? error.mensaje : null;
  }
}
