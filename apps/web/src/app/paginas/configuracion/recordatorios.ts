import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

const EVENTOS: Record<string, string> = {
  por_aprobar: 'Solicitud por aprobar',
  vencida: 'Etapa vencida',
  tarea_vencida: 'Tarea vencida',
  documento_por_vencer: 'Documento por vencer',
};

interface Configurado {
  evento: string;
  cadaHoras: number | null;
  maximo: number | null;
}

interface Regla {
  evento: string;
  activo: boolean;
  cadaHoras: number;
  maximo: number;
}

interface EnvioRegistrado {
  id: string;
  destinatario: string;
  asunto: string;
  estado: string;
  intentos: number;
  causa: string | null;
  creado: string;
}

/** Recordatorios por evento y registro de envíos de correo (HU-065). */
@Component({
  selector: 'app-recordatorios',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Paginador, FechaPipe],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Recordatorios y envíos</h1>

    <section class="tarjeta mt-4" aria-labelledby="t-recordatorios">
      <h2 id="t-recordatorios" class="text-lg font-semibold">Recordatorios</h2>
      <p class="text-sm text-slate-600">Se repiten mientras el asunto siga pendiente.</p>
      <app-mensajes [envio]="guardado" />
      <form class="mt-3 grid gap-4" (ngSubmit)="guardar()" novalidate>
        @for (regla of reglas(); track regla.evento) {
          <fieldset class="grid gap-3 border-b border-slate-200 pb-3 sm:grid-cols-3">
            <legend class="font-medium">{{ nombre(regla.evento) }}</legend>
            <label class="flex min-h-11 items-center gap-2 self-end">
              <input
                type="checkbox"
                class="size-5"
                [name]="'activo-' + regla.evento"
                [(ngModel)]="regla.activo"
              />
              Recordar
            </label>
            <app-campo etiqueta="Cada cuántas horas">
              <input
                type="number"
                class="campo"
                min="1"
                max="720"
                [name]="'horas-' + regla.evento"
                [disabled]="!regla.activo"
                [(ngModel)]="regla.cadaHoras"
              />
            </app-campo>
            <app-campo etiqueta="Máximo de veces">
              <input
                type="number"
                class="campo"
                min="1"
                max="10"
                [name]="'maximo-' + regla.evento"
                [disabled]="!regla.activo"
                [(ngModel)]="regla.maximo"
              />
            </app-campo>
          </fieldset>
        }
        <div>
          <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
            Guardar
          </button>
        </div>
      </form>
    </section>

    <section class="tarjeta mt-4" aria-labelledby="t-envios">
      <h2 id="t-envios" class="text-lg font-semibold">Registro de envíos</h2>
      <app-mensajes [envio]="envio" />
      <app-campo class="mt-2 max-w-xs" etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="estado" (ngModelChange)="ver(1)">
          <option value="">Todos</option>
          <option value="Pendiente">Pendiente</option>
          <option value="Enviado">Enviado</option>
          <option value="Fallido">Fallido</option>
          <option value="Omitido">Omitido</option>
        </select>
      </app-campo>
      @if (envios(); as pagina) {
        <ul class="mt-2 divide-y divide-slate-200">
          @for (item of pagina.elementos; track item.id) {
            <li class="py-2 break-words">
              <strong>{{ item.estado }}</strong> · {{ item.asunto }}
              <span class="block text-sm text-slate-600">
                {{ item.destinatario }} · {{ item.creado | fecha: true }} · Intentos:
                {{ item.intentos }}
              </span>
              @if (item.causa) {
                <span class="block text-sm text-red-700">{{ item.causa }}</span>
              }
            </li>
          } @empty {
            <li class="py-2">No hay envíos.</li>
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
export class Recordatorios {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly reglas = signal<Regla[]>([]);
  protected readonly envios = signal<Pagina<EnvioRegistrado> | null>(null);
  protected estado = '';

  constructor() {
    void this.guardado.ejecutar(() => this.cargar());
    void this.ver(1);
  }

  protected nombre(evento: string): string {
    return EVENTOS[evento] ?? evento;
  }

  private async cargar(): Promise<void> {
    const configurados = await this.api.get<Configurado[]>('/notificaciones/recordatorios');
    this.reglas.set(
      configurados.map((c) => ({
        evento: c.evento,
        activo: c.cadaHoras !== null,
        cadaHoras: c.cadaHoras ?? 24,
        maximo: c.maximo ?? 3,
      })),
    );
  }

  protected async guardar(): Promise<void> {
    const reglas = this.reglas()
      .filter((r) => r.activo)
      .map(({ evento, cadaHoras, maximo }) => ({ evento, cadaHoras, maximo }));
    await this.guardado.ejecutar(
      () => this.api.put('/notificaciones/recordatorios', { reglas }),
      'Guardado.',
    );
  }

  protected async ver(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.envios.set(
        await this.api.get<Pagina<EnvioRegistrado>>('/notificaciones/envios', {
          estado: this.estado || undefined,
          pagina,
        }),
      ),
    );
  }
}
