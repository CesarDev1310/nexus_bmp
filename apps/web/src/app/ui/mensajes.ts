import { Component, input } from '@angular/core';
import type { Envio } from '../nucleo/envio';

/** Resultado de una acción: el error se anuncia como alerta y el éxito como estado. */
@Component({
  selector: 'app-mensajes',
  host: { class: 'block' },
  template: `
    @if (envio().fallo(); as fallo) {
      <p role="alert" class="my-3 rounded-md border border-red-700 bg-red-50 p-3 text-red-800">
        {{ fallo.mensaje }}
      </p>
    }
    @if (envio().hecho(); as texto) {
      <p role="status" class="my-3 rounded-md border border-green-700 bg-green-50 p-3">
        {{ texto }}
      </p>
    }
  `,
})
export class Mensajes {
  readonly envio = input.required<Envio>();
}
