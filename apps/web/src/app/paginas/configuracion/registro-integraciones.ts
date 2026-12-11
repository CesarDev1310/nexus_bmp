import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import type { Credencial } from './credenciales';
import type { Webhook } from './webhooks';

interface Registrada {
  id: string;
  fecha: string;
  origen: string;
  operacion: string;
  resultado: number | null;
  exito: boolean;
  error: string | null;
}

/** Llamadas recibidas y envíos hechos, por 90 días (HU-069 CA2). */
@Component({
  selector: 'app-registro-integraciones',
  imports: [FormsModule, FechaPipe, Campo, Mensajes, Paginador],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-registro">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-registro" class="text-lg font-semibold">Registro de integraciones</h2>
        <button type="button" class="boton-secundario" (click)="ver(1)">Actualizar</button>
      </div>
      <p class="text-sm text-slate-600">Se conserva 90 días.</p>
      <app-mensajes [envio]="envio" />
      <div class="mt-2 grid gap-3 sm:grid-cols-3">
        <app-campo etiqueta="Credencial">
          <select
            class="campo"
            name="credencial"
            [(ngModel)]="credencialId"
            (ngModelChange)="ver(1)"
          >
            <option value="">Todas</option>
            @for (item of credenciales(); track item.id) {
              <option [value]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
        <app-campo etiqueta="Webhook">
          <select class="campo" name="webhook" [(ngModel)]="webhookId" (ngModelChange)="ver(1)">
            <option value="">Todos</option>
            @for (item of webhooks(); track item.id) {
              <option [value]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
        <label class="flex min-h-11 items-center gap-2 self-end">
          <input
            type="checkbox"
            class="size-6"
            name="soloErrores"
            [(ngModel)]="soloErrores"
            (ngModelChange)="ver(1)"
          />
          Solo errores
        </label>
      </div>
      @if (lista(); as pagina) {
        <ul class="mt-2 divide-y divide-slate-200">
          @for (item of pagina.elementos; track item.id) {
            <li class="py-2 break-words">
              <strong>{{ item.exito ? 'Correcto' : 'Error' }}</strong> · {{ item.origen }}
              <span class="block text-sm break-all text-slate-600">
                {{ item.fecha | fecha: true }} · {{ item.operacion }}
                @if (item.resultado) {
                  · {{ item.resultado }}
                }
              </span>
              @if (item.error) {
                <span class="block text-sm break-all text-red-700">{{ item.error }}</span>
              }
            </li>
          } @empty {
            <li class="py-2">No hay registros.</li>
          }
        </ul>
        <app-paginador
          [pagina]="pagina.pagina"
          [tamano]="pagina.tamano"
          [total]="pagina.total"
          (cambiar)="ver($event)"
        />
      }
    </section>
  `,
})
export class RegistroIntegraciones {
  private readonly api = inject(Api);

  readonly credenciales = input<Credencial[]>([]);
  readonly webhooks = input<Webhook[]>([]);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Registrada> | null>(null);
  protected credencialId = '';
  protected webhookId = '';
  protected soloErrores = false;

  constructor() {
    void this.ver(1);
  }

  protected async ver(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<Registrada>>('/integraciones/registro', {
          credencialId: this.credencialId,
          webhookId: this.webhookId,
          soloErrores: this.soloErrores || undefined,
          pagina,
        }),
      ),
    );
  }
}
