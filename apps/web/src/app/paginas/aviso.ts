import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

/** Sin permiso para la pantalla, o sin conexión al cargarla. */
@Component({
  selector: 'app-aviso',
  imports: [RouterLink],
  template: `
    <main class="mx-auto max-w-md p-4">
      <h1 class="titulo">{{ datos['titulo'] }}</h1>
      <p class="mt-3">{{ datos['texto'] }}</p>
      <p class="mt-3"><a routerLink="/">Ir al inicio</a></p>
    </main>
  `,
})
export class Aviso {
  protected readonly datos = inject(ActivatedRoute).snapshot.data;
}
