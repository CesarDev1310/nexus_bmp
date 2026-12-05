import { Component, input } from '@angular/core';
import {
  cambiosDe,
  datosDe,
  type EntradaAuditoria,
  nombreAccion,
  nombreEntidad,
  RESULTADOS,
} from '../nucleo/auditoria';
import { FechaPipe } from '../nucleo/formato';

/** Eventos de la bitácora, con lo que cambió en cada uno (HU-011, HU-047 y HU-067). */
@Component({
  selector: 'app-entradas-auditoria',
  imports: [FechaPipe],
  host: { class: 'block' },
  template: `
    <ul class="divide-y divide-slate-200">
      @for (entrada of entradas(); track entrada.id) {
        <li class="py-3 break-words">
          <p>
            <strong>{{ accion(entrada.accion) }}</strong>
            @if (entrada.resultado !== 'exito') {
              <span class="text-red-700">· {{ resultados[entrada.resultado] }}</span>
            }
          </p>
          <p class="text-sm text-slate-700">
            {{ entrada.fecha | fecha }} · {{ entrada.usuario }} · {{ entidad(entrada.entidad) }}
            @if (entrada.ip) {
              · IP {{ entrada.ip }}
            }
          </p>
          @if (cambios(entrada).length > 0 || datos(entrada).length > 0 || entrada.entidadId) {
            <details class="mt-1">
              <summary class="cursor-pointer text-sm text-blue-800">Ver detalle</summary>
              @if (entrada.entidadId) {
                <p class="mt-1 text-sm">Identificador: {{ entrada.entidadId }}</p>
              }
              @for (cambio of cambios(entrada); track $index) {
                <p class="mt-1 text-sm">
                  <span class="font-medium">{{ cambio.campo }}:</span>
                  {{ cambio.antes ?? 'vacío' }} → {{ cambio.despues ?? 'vacío' }}
                </p>
              }
              @for (dato of datos(entrada); track dato[0]) {
                <p class="mt-1 text-sm">
                  <span class="font-medium">{{ dato[0] }}:</span> {{ dato[1] }}
                </p>
              }
            </details>
          }
        </li>
      }
    </ul>
  `,
})
export class EntradasAuditoria {
  readonly entradas = input.required<EntradaAuditoria[]>();

  protected readonly resultados = RESULTADOS;
  protected readonly accion = nombreAccion;
  protected readonly entidad = nombreEntidad;
  protected readonly cambios = cambiosDe;
  protected readonly datos = datosDe;
}
