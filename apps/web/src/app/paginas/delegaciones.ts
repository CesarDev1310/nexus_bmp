import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { SesionService } from '../sesion/sesion.service';
import { Campo } from '../ui/campo';
import { ConfirmacionService } from '../ui/confirmacion';
import { Mensajes } from '../ui/mensajes';
import type { Referencia } from './solicitudes/modelos';

interface Delegacion {
  id: string;
  titular: Referencia;
  delegado: Referencia;
  desde: string;
  hasta: string;
  estado: 'Programada' | 'Vigente' | 'Finalizada' | 'Anulada';
}

interface Respuesta {
  hoy: string;
  delegaciones: Delegacion[];
  candidatos: Referencia[];
}

/** Los días no tienen hora ni zona: se muestran tal cual. */
const dia = (texto: string) => texto.split('-').reverse().join('/');

/** Delegación por ausencia (HU-059). */
@Component({
  selector: 'app-delegaciones',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <section class="tarjeta mt-4" aria-labelledby="t-delegaciones">
      <h2 id="t-delegaciones" class="text-lg font-semibold">Delegación por ausencia</h2>
      <p class="mt-1 text-sm text-slate-600">
        Durante esos días, quien elija decide lo que usted tenga por aprobar.
      </p>
      <app-mensajes [envio]="envio" />

      @if (datos(); as d) {
        <form class="mt-3 grid gap-3 sm:grid-cols-3" (ngSubmit)="crear()" novalidate>
          <app-campo
            etiqueta="Delegar en"
            [obligatorio]="true"
            [error]="envio.errorDe('delegadoId')"
          >
            <select class="campo" name="delegado" [(ngModel)]="delegadoId">
              @for (persona of d.candidatos; track persona.id) {
                <option [ngValue]="persona.id">{{ persona.nombre }}</option>
              }
            </select>
          </app-campo>
          <app-campo etiqueta="Primer día" [obligatorio]="true" [error]="envio.errorDe('desde')">
            <input class="campo" type="date" name="desde" [min]="d.hoy" [(ngModel)]="desde" />
          </app-campo>
          <app-campo
            etiqueta="Último día"
            [obligatorio]="true"
            ayuda="Como máximo 90 días."
            [error]="envio.errorDe('hasta')"
          >
            <input class="campo" type="date" name="hasta" [min]="d.hoy" [(ngModel)]="hasta" />
          </app-campo>
          <div class="sm:col-span-3">
            <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
              Delegar
            </button>
          </div>
        </form>

        <ul class="mt-3 divide-y divide-slate-200">
          @for (item of d.delegaciones; track item.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2">
              <p class="min-w-0 break-words">
                {{ item.titular.nombre }} delega en {{ item.delegado.nombre }} ·
                {{ formato(item.desde) }} a {{ formato(item.hasta) }} · {{ item.estado }}
              </p>
              @if (item.titular.id === yo() && abierta(item)) {
                <button
                  type="button"
                  class="boton-peligro"
                  [attr.aria-label]="'Anular la delegación en ' + item.delegado.nombre"
                  (click)="anular(item)"
                >
                  Anular
                </button>
              }
            </li>
          } @empty {
            <li class="py-2">No tiene delegaciones.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class Delegaciones {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);

  protected readonly envio = new Envio();
  protected readonly datos = signal<Respuesta | null>(null);
  protected readonly formato = dia;
  protected delegadoId = '';
  protected desde = '';
  protected hasta = '';
  /** Repetir el envío no crea otra (sección 2.2). */
  private clave = crypto.randomUUID();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  protected yo(): string | undefined {
    return this.sesion.sesion()?.usuario.id;
  }

  protected abierta(item: Delegacion): boolean {
    return item.estado === 'Vigente' || item.estado === 'Programada';
  }

  private async cargar(): Promise<void> {
    this.datos.set(await this.api.get<Respuesta>('/delegaciones'));
  }

  protected async crear(): Promise<void> {
    await this.envio.ejecutar(async () => {
      const cuerpo = { delegadoId: this.delegadoId, desde: this.desde, hasta: this.hasta };
      await this.api.post('/delegaciones', cuerpo, this.clave);
      this.clave = crypto.randomUUID();
      this.delegadoId = this.desde = this.hasta = '';
      await this.cargar();
    }, 'Delegación registrada.');
  }

  protected async anular(item: Delegacion): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Anular la delegación',
      texto: `Lo pendiente vuelve a sus manos y ${item.delegado.nombre} deja de decidirlo.`,
      accion: 'Anular',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(`/delegaciones/${item.id}/anular`);
      await this.cargar();
    }, 'Delegación anulada.');
  }
}
