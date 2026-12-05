import { Component, input } from '@angular/core';

/** Columna centrada de las pantallas previas a la sesión. */
@Component({
  selector: 'app-marco-publico',
  template: `
    <main class="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center p-4">
      <h1 class="titulo">{{ titulo() }}</h1>
      <ng-content />
    </main>
  `,
})
export class MarcoPublico {
  readonly titulo = input.required<string>();
}
