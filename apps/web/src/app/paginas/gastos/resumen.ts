import { Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { type DetalleGasto, dia } from './modelos';

/** Lo propio de un gasto en el detalle de su solicitud (HU-031 CA3 y HU-062 CA2). */
@Component({
  selector: 'app-resumen-gasto',
  imports: [RouterLink, Mensajes],
  host: { class: 'block' },
  template: `
    <p class="mt-4">
      Estado del gasto: <strong data-testid="estado-gasto">{{ gasto().estado }}</strong>
    </p>
    @if (gasto().rendicion; as rendicion) {
      <p class="mt-1 break-words">
        Se tramita con la rendición
        <a [routerLink]="['/solicitudes', rendicion.id]">
          {{ rendicion.codigo ?? rendicion.asunto }}</a>: se envía y se aprueba junto con ella.
      </p>
    }
    @if (gasto().duplicados.length > 0) {
      <div class="mt-4 rounded-md border border-amber-700 bg-amber-50 p-3" role="alert">
        <p class="font-semibold">Posible duplicado</p>
        <p class="text-sm">Mismo proveedor, número de comprobante e importe que:</p>
        <ul class="list-inside list-disc text-sm">
          @for (otro of gasto().duplicados; track otro.id) {
            <li>
              <a [routerLink]="['/solicitudes', otro.id]">{{ otro.codigo ?? 'Borrador' }}</a>
              · {{ otro.estado }} · {{ fecha(otro.fecha) }}
            </li>
          }
        </ul>
      </div>
    }
    <app-mensajes [envio]="envio" />
    @if (gasto().acciones.anular) {
      <p class="mt-4">
        <button type="button" class="boton-peligro" (click)="anular()">Anular gasto</button>
      </p>
    }
  `,
})
export class ResumenGasto {
  readonly gasto = input.required<DetalleGasto>();
  readonly cambio = output<void>();

  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly envio = new Envio();
  protected readonly fecha = dia;

  protected async anular(): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Anular el gasto',
      texto: 'Dejará de contar como gasto ejecutado. No puede deshacerse.',
      accion: 'Anular gasto',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (!respuesta) return;
    const { id, version } = this.gasto();
    await this.envio.ejecutar(() =>
      this.api.post(`/gastos/${id}/anulacion`, { version, motivo: respuesta.motivo }),
    );
    this.cambio.emit();
  }
}
