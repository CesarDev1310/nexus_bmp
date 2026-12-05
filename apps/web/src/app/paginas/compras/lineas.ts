import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Campo } from '../../ui/campo';
import { type LineaEdicion, lineaVacia } from './modelos';
import { totalDeLinea } from './montos';

/** Líneas de una solicitud de compra (HU-024). */
@Component({
  selector: 'app-lineas-compra',
  imports: [FormsModule, Campo],
  host: { class: 'block' },
  template: `
    @for (linea of lineas(); track linea; let i = $index) {
      <fieldset class="mb-3 rounded-md border border-slate-300 p-3">
        <legend class="px-1 font-medium">Línea {{ i + 1 }}</legend>
        <div class="grid gap-3 sm:grid-cols-6">
          <app-campo class="sm:col-span-2" etiqueta="Clase">
            <select class="campo" [(ngModel)]="linea.clase">
              <option value="bien">Bien</option>
              <option value="servicio">Servicio</option>
            </select>
          </app-campo>
          <app-campo class="sm:col-span-4" etiqueta="Descripción" [obligatorio]="true">
            <input class="campo" maxlength="2000" [(ngModel)]="linea.descripcion" />
          </app-campo>
          <app-campo class="sm:col-span-2" etiqueta="Cantidad" [obligatorio]="true">
            <input class="campo" inputmode="decimal" maxlength="15" [(ngModel)]="linea.cantidad" />
          </app-campo>
          <app-campo class="sm:col-span-2" etiqueta="Unidad" [obligatorio]="true">
            <input class="campo" maxlength="30" [(ngModel)]="linea.unidad" />
          </app-campo>
          <app-campo class="sm:col-span-2" etiqueta="Precio unitario" [obligatorio]="true">
            <input class="campo" inputmode="decimal" maxlength="15" [(ngModel)]="linea.precio" />
          </app-campo>
          <app-campo class="sm:col-span-2" etiqueta="Impuesto %">
            <input class="campo" inputmode="decimal" maxlength="6" [(ngModel)]="linea.tasa" />
          </app-campo>
          <p class="self-end py-2 sm:col-span-2">
            Total de la línea: <strong>{{ total(linea) }}</strong>
          </p>
          <div class="self-end sm:col-span-2">
            <button
              type="button"
              class="boton-peligro"
              [disabled]="lineas().length === 1"
              [attr.aria-label]="'Quitar la línea ' + (i + 1)"
              (click)="quitar(i)"
            >
              Quitar
            </button>
          </div>
        </div>
      </fieldset>
    }
    <button
      type="button"
      class="boton-secundario"
      [disabled]="lineas().length >= 200"
      (click)="agregar()"
    >
      Agregar línea
    </button>
  `,
})
export class LineasCompra {
  /** Se modifica en el sitio. */
  readonly lineas = input.required<LineaEdicion[]>();
  /** Se agregó o quitó una línea: los cambios de texto ya burbujean solos. */
  readonly cambio = output<void>();

  protected total(linea: LineaEdicion): string {
    return totalDeLinea(linea.cantidad, linea.precio, linea.tasa) ?? '—';
  }

  protected agregar(): void {
    this.lineas().push(lineaVacia());
    this.cambio.emit();
  }

  protected quitar(indice: number): void {
    this.lineas().splice(indice, 1);
    this.cambio.emit();
  }
}
