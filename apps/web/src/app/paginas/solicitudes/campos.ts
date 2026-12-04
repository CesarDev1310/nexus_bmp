import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Campo } from '../../ui/campo';
import type { CampoFormulario, Importe } from './modelos';
import type { Edicion } from './valores';

/** Controles de un formulario definido por el tipo de solicitud (HU-017). */
@Component({
  selector: 'app-campos-solicitud',
  imports: [FormsModule, Campo],
  host: {
    class: 'grid gap-4 sm:grid-cols-2',
    '(input)': 'cambio.emit()',
    '(change)': 'cambio.emit()',
  },
  template: `
    @for (campo of campos(); track campo.id) {
      @switch (campo.tipo) {
        @case ('casilla') {
          <div>
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                class="size-5"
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
          <fieldset class="grid gap-3 sm:col-span-2 sm:grid-cols-3">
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
  readonly cambio = output<void>();

  protected importe(campo: CampoFormulario): Importe {
    return this.valores()[campo.id] as Importe;
  }

  protected errorDe(campo: CampoFormulario): string | null {
    const error = this.error();
    return error?.campo === campo.id ? error.mensaje : null;
  }
}
