import { Component, input } from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';
import type { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import type { productoNuevo } from './modelos';

/** Campos de un producto, compartidos por el alta y la edición. */
@Component({
  selector: 'app-formulario-producto',
  imports: [FormsModule, Campo],
  viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
  host: { class: 'grid gap-3 sm:grid-cols-3' },
  template: `
    <app-campo etiqueta="SKU" [obligatorio]="true" [error]="envio().errorDe('sku')">
      <input class="campo" name="sku" maxlength="40" [(ngModel)]="datos().sku" />
    </app-campo>
    <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="envio().errorDe('nombre')">
      <input class="campo" name="nombre" maxlength="150" [(ngModel)]="datos().nombre" />
    </app-campo>
    <app-campo etiqueta="Categoría" [error]="envio().errorDe('categoria')">
      <input class="campo" name="categoria" maxlength="150" [(ngModel)]="datos().categoria" />
    </app-campo>
    <app-campo etiqueta="Unidad" [obligatorio]="true" [error]="envio().errorDe('unidad')">
      <input class="campo" name="unidad" maxlength="20" [(ngModel)]="datos().unidad" />
    </app-campo>
    <app-campo etiqueta="Decimales permitidos" [error]="envio().errorDe('decimales')">
      <select class="campo" name="decimales" [(ngModel)]="datos().decimales">
        @for (cifras of [0, 1, 2, 3]; track cifras) {
          <option [ngValue]="cifras">{{ cifras }}</option>
        }
      </select>
    </app-campo>
    <div>
      <label class="flex min-h-11 items-center gap-2">
        <input type="checkbox" name="activo" [(ngModel)]="datos().activo" />
        Activo
      </label>
      @if (envio().errorDe('activo'); as error) {
        <p class="text-sm text-red-700">{{ error }}</p>
      }
    </div>
  `,
})
export class FormularioProducto {
  readonly datos = input.required<ReturnType<typeof productoNuevo>>();
  readonly envio = input.required<Envio>();
}
