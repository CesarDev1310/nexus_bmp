import { Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-paginador',
  host: { class: 'block' },
  template: `
    @if (total() > tamano()) {
      <nav class="mt-4 flex flex-wrap items-center justify-between gap-3" aria-label="Paginación">
        <button
          type="button"
          class="boton-secundario"
          [disabled]="pagina() <= 1"
          (click)="cambiar.emit(pagina() - 1)"
        >
          Anterior
        </button>
        <span>Página {{ pagina() }} de {{ paginas() }}</span>
        <button
          type="button"
          class="boton-secundario"
          [disabled]="pagina() >= paginas()"
          (click)="cambiar.emit(pagina() + 1)"
        >
          Siguiente
        </button>
      </nav>
    }
  `,
})
export class Paginador {
  readonly pagina = input.required<number>();
  readonly total = input.required<number>();
  readonly tamano = input(20);
  readonly cambiar = output<number>();

  protected readonly paginas = computed(() => Math.ceil(this.total() / this.tamano()));
}
