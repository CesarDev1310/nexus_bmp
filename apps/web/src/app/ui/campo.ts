import { afterEveryRender, Component, ElementRef, inject, input } from '@angular/core';

let siguiente = 0;

/**
 * Etiqueta, ayuda y error junto al control proyectado, enlazados para lectores de pantalla.
 */
@Component({
  selector: 'app-campo',
  host: { class: 'block min-w-0' },
  template: `
    <label class="mb-1 block font-medium break-words" [for]="id">
      {{ etiqueta() }}
      @if (obligatorio()) {
        <span aria-hidden="true">*</span>
      }
    </label>
    <ng-content />
    @if (ayuda()) {
      <p class="mt-1 text-sm break-words text-slate-600" [id]="id + '-ayuda'">{{ ayuda() }}</p>
    }
    @if (error()) {
      <p class="mt-1 text-sm text-red-700" [id]="id + '-error'">{{ error() }}</p>
    }
  `,
})
export class Campo {
  readonly etiqueta = input.required<string>();
  readonly obligatorio = input(false);
  readonly ayuda = input<string | null | undefined>(null);
  readonly error = input<string | null>(null);

  protected readonly id = `campo-${(siguiente += 1)}`;
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterEveryRender(() => this.enlazar());
  }

  private enlazar(): void {
    const control = this.elemento.nativeElement.querySelector('input, select, textarea');
    if (!control) return;
    control.id = this.id;
    const descripciones = [
      this.ayuda() ? `${this.id}-ayuda` : '',
      this.error() ? `${this.id}-error` : '',
    ]
      .join(' ')
      .trim();
    if (descripciones) control.setAttribute('aria-describedby', descripciones);
    else control.removeAttribute('aria-describedby');
    control.setAttribute('aria-invalid', String(!!this.error()));
    if (this.obligatorio()) control.setAttribute('aria-required', 'true');
    else control.removeAttribute('aria-required');
  }
}
