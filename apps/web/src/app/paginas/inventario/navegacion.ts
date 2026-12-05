import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Pasa entre existencias, productos y almacenes. */
@Component({
  selector: 'app-navegacion-inventario',
  imports: [RouterLink, RouterLinkActive],
  host: { class: 'block' },
  template: `
    <nav aria-label="Inventario" class="mt-3 flex flex-wrap gap-2">
      @for (enlace of enlaces; track enlace.ruta) {
        <a
          class="boton-secundario"
          [routerLink]="enlace.ruta"
          routerLinkActive="bg-blue-100 font-semibold"
          [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page"
        >
          {{ enlace.texto }}
        </a>
      }
    </nav>
  `,
})
export class NavegacionInventario {
  protected readonly enlaces = [
    { ruta: '/inventario', texto: 'Existencias' },
    { ruta: '/inventario/productos', texto: 'Productos' },
    { ruta: '/inventario/almacenes', texto: 'Almacenes' },
  ];
}
