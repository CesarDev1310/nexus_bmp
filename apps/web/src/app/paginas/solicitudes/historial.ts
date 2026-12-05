import { Component, input } from '@angular/core';
import { FechaPipe } from '../../nucleo/formato';
import type { Evento, Referencia } from './modelos';

const TITULO: Record<string, string> = {
  creacion: 'Creación',
  envio: 'Envío',
  reenvio: 'Reenvío',
  aprobacion: 'Aprobación',
  rechazo: 'Rechazo',
  observacion: 'Observación',
  cancelacion: 'Cancelación',
  anulacion: 'Anulación',
  reasignacion: 'Reasignación',
  aprobadores: 'Cambio de aprobadores',
  vencimiento: 'Plazo vencido',
  cierre: 'Cierre',
  modificacion_cerrada: 'Modificación de solicitud cerrada',
  rendicion: 'Rendición de gastos',
};

/** Línea de tiempo (HU-021 CA1). */
@Component({
  selector: 'app-historial',
  imports: [FechaPipe],
  template: `
    <h2 class="text-lg font-semibold">Historial</h2>
    <ol class="mt-2 border-l-2 border-slate-300 pl-4">
      @for (evento of eventos(); track $index) {
        <li class="py-2 break-words">
          <p>
            <strong>{{ titulo(evento.tipo) }}</strong>
            @if (evento.etapa) {
              · etapa {{ evento.etapa }}
            }
          </p>
          <p class="text-sm text-slate-700">
            {{ evento.fecha | fecha }} · {{ evento.usuario?.nombre ?? 'Sistema' }}
            @if (evento.enNombreDe) {
              <span>en nombre de {{ evento.enNombreDe.nombre }}</span>
            }
          </p>
          @if (evento.de.length > 0 || evento.a.length > 0) {
            <p class="text-sm">
              De {{ nombres(evento.de) || 'nadie' }} a {{ nombres(evento.a) || 'nadie' }}
            </p>
          }
          @if (evento.cambios.length > 0) {
            <p class="text-sm">Cambió: {{ evento.cambios.join(', ') }}</p>
          }
          @if (evento.comentario) {
            <p class="mt-1 whitespace-pre-wrap">{{ evento.comentario }}</p>
          }
        </li>
      }
    </ol>
  `,
})
export class Historial {
  readonly eventos = input.required<Evento[]>();

  protected titulo(tipo: string): string {
    return TITULO[tipo] ?? tipo;
  }

  protected nombres(lista: Referencia[]): string {
    return lista.map((r) => r.nombre).join(', ');
  }
}
