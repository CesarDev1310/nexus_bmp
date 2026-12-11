import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { Mensajes } from '../ui/mensajes';

interface Preferencia {
  evento: string;
  interna: boolean;
  correo: boolean;
  obligatorio: boolean;
}

const EVENTOS: Record<string, string> = {
  por_aprobar: 'Solicitud por aprobar',
  aprobada: 'Solicitud aprobada',
  rechazada: 'Solicitud rechazada',
  observada: 'Solicitud observada',
  vencida: 'Etapa vencida',
  sin_aprobador: 'Etapa sin aprobador',
  reasignada: 'Etapa reasignada',
  delegada: 'Etapa delegada',
  anulada: 'Solicitud anulada',
  tarea_asignada: 'Tarea asignada',
  tarea_por_vencer: 'Tarea por vencer',
  tarea_vencida: 'Tarea vencida',
  desviacion: 'Desviación presupuestaria',
  stock_minimo: 'Stock mínimo',
  documento_por_vencer: 'Documento por vencer',
  consumo_plan: 'Consumo del plan',
  anomalia: 'Anomalías por revisar',
  pago: 'Pagos del plan',
  automatizacion: 'Reglas de automatización',
  invitacion: 'Invitación a la plataforma',
  recuperacion: 'Recuperación de contraseña',
  seguridad: 'Avisos de seguridad',
};

/** Canales por tipo de evento (HU-064). */
@Component({
  selector: 'app-preferencias-aviso',
  imports: [FormsModule, Mensajes],
  template: `
    <section class="tarjeta mt-4" aria-labelledby="t-avisos">
      <h2 id="t-avisos" class="text-lg font-semibold">Mis avisos</h2>
      <app-mensajes [envio]="envio" />
      <form class="mt-2" (ngSubmit)="guardar()" novalidate>
        <div class="overflow-x-auto">
          <table class="tabla">
            <thead>
              <tr>
                <th scope="col">Evento</th>
                <th scope="col">En NEXUS</th>
                <th scope="col">Correo</th>
              </tr>
            </thead>
            <tbody>
              @for (p of lista(); track p.evento) {
                <tr>
                  <th scope="row" class="font-normal">
                    {{ nombre(p.evento) }}
                    @if (p.obligatorio) {
                      <span class="text-slate-600">(obligatorio)</span>
                    }
                  </th>
                  <td>
                    <input
                      type="checkbox"
                      class="size-6"
                      [attr.aria-label]="nombre(p.evento) + ': en NEXUS'"
                      [disabled]="p.obligatorio"
                      [ngModelOptions]="{ standalone: true }"
                      [(ngModel)]="p.interna"
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      class="size-6"
                      [attr.aria-label]="nombre(p.evento) + ': correo'"
                      [disabled]="p.obligatorio"
                      [ngModelOptions]="{ standalone: true }"
                      [(ngModel)]="p.correo"
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <button type="submit" class="boton-primario mt-3" [disabled]="envio.ocupado()">
          Guardar avisos
        </button>
      </form>
    </section>
  `,
})
export class PreferenciasAviso {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Preferencia[]>([]);

  constructor() {
    void this.envio.ejecutar(async () => {
      this.lista.set(await this.api.get<Preferencia[]>('/notificaciones/preferencias'));
    });
  }

  protected nombre(evento: string): string {
    return EVENTOS[evento] ?? evento;
  }

  protected async guardar(): Promise<void> {
    await this.envio.ejecutar(
      () =>
        this.api.put('/notificaciones/preferencias', {
          eventos: this.lista()
            .filter((p) => !p.obligatorio)
            .map(({ evento, interna, correo }) => ({ evento, interna, correo })),
        }),
      'Preferencias guardadas.',
    );
  }
}
