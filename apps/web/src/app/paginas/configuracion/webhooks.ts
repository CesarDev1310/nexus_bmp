import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { Secreto } from './secreto';

const EVENTOS: Record<string, string> = {
  'solicitud.creacion': 'Solicitud creada',
  'solicitud.actualizacion': 'Solicitud actualizada',
  'solicitud.cambio_estado': 'Solicitud cambia de estado',
  'tarea.creacion': 'Tarea creada',
  'tarea.actualizacion': 'Tarea actualizada',
  'tarea.cambio_estado': 'Tarea cambia de estado',
};

export interface Webhook {
  id: string;
  nombre: string;
  url: string;
  eventos: string[];
  activo: boolean;
  version: number;
}

interface Entrega {
  id: string;
  webhook: string;
  tipo: string;
  estado: string;
  intentos: number;
  creada: string;
}

const nuevo = () => ({
  id: null as string | null,
  version: 1,
  nombre: '',
  url: '',
  eventos: {} as Record<string, boolean>,
  activo: true,
});

/** Avisos a otros sistemas y sus entregas (HU-081). */
@Component({
  selector: 'app-webhooks',
  imports: [FormsModule, FechaPipe, Campo, Mensajes, Paginador, Secreto],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-webhooks">
      <h2 id="t-webhooks" class="text-lg font-semibold">Webhooks</h2>
      <p class="text-sm text-slate-600">NEXUS avisa a su sistema cuando algo ocurre.</p>
      <app-mensajes [envio]="envio" />
      @if (secreto(); as valor) {
        <app-secreto titulo="Secreto de firma" [valor]="valor" (cerrar)="secreto.set(null)" />
      }

      <ul class="mt-2 divide-y divide-slate-200">
        @for (item of lista(); track item.id) {
          <li class="py-2 break-words">
            <strong>{{ item.nombre }}</strong> · {{ item.activo ? 'Activo' : 'Inactivo' }}
            <span class="block text-sm break-all text-slate-600">{{ item.url }}</span>
            <span class="mt-1 flex flex-wrap gap-2">
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Editar ' + item.nombre"
                (click)="editar(item)"
              >
                Editar
              </button>
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Nuevo secreto para ' + item.nombre"
                (click)="cambiarSecreto(item)"
              >
                Nuevo secreto
              </button>
            </span>
          </li>
        } @empty {
          <li class="py-2">No hay webhooks.</li>
        }
      </ul>

      <h3 class="mt-4 font-semibold">{{ edicion.id ? 'Editar webhook' : 'Nuevo webhook' }}</h3>
      <app-mensajes [envio]="guardado" />
      <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
        <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
          <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
        </app-campo>
        <app-campo
          etiqueta="Dirección (https)"
          [obligatorio]="true"
          [error]="guardado.errorDe('url')"
        >
          <input type="url" class="campo" name="url" maxlength="500" [(ngModel)]="edicion.url" />
        </app-campo>
        <fieldset class="sm:col-span-2">
          <legend class="font-medium">Eventos</legend>
          @for (evento of claves; track evento) {
            <label class="mr-4 inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                class="size-6"
                [name]="evento"
                [(ngModel)]="edicion.eventos[evento]"
              />
              {{ eventos[evento] }}
            </label>
          }
          @if (guardado.errorDe('eventos'); as error) {
            <p class="text-sm text-red-700">{{ error }}</p>
          }
        </fieldset>
        <label class="flex min-h-11 items-center gap-2">
          <input type="checkbox" class="size-6" name="activo" [(ngModel)]="edicion.activo" />
          Activo
        </label>
        <div class="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
            Guardar webhook
          </button>
          @if (edicion.id) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold">Entregas</h3>
        <button type="button" class="boton-secundario" (click)="verEntregas(1)">Actualizar</button>
      </div>
      <app-mensajes [envio]="historial" />
      @if (entregas(); as pagina) {
        <ul class="mt-2 divide-y divide-slate-200">
          @for (item of pagina.elementos; track item.id) {
            <li class="py-2 break-words">
              <strong>{{ item.estado }}</strong> · {{ item.webhook }}
              <span class="block text-sm text-slate-600">
                {{ eventos[item.tipo] || item.tipo }} · {{ item.creada | fecha: true }} · Intentos:
                {{ item.intentos }}
              </span>
            </li>
          } @empty {
            <li class="py-2">No hay entregas.</li>
          }
        </ul>
        <app-paginador
          [pagina]="pagina.pagina"
          [tamano]="pagina.tamano"
          [total]="pagina.total"
          (cambiar)="verEntregas($event)"
        />
      }
    </section>
  `,
})
export class Webhooks {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly cargados = output<Webhook[]>();

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly historial = new Envio();
  protected readonly lista = signal<Webhook[]>([]);
  protected readonly entregas = signal<Pagina<Entrega> | null>(null);
  protected readonly secreto = signal<string | null>(null);
  protected readonly eventos = EVENTOS;
  protected readonly claves = Object.keys(EVENTOS);
  protected edicion = nuevo();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
    void this.verEntregas(1);
  }

  private async cargar(): Promise<void> {
    const lista = await this.api.get<Webhook[]>('/integraciones/webhooks');
    this.lista.set(lista);
    this.cargados.emit(lista);
  }

  protected async verEntregas(pagina: number): Promise<void> {
    await this.historial.ejecutar(async () =>
      this.entregas.set(await this.api.get<Pagina<Entrega>>('/integraciones/entregas', { pagina })),
    );
  }

  protected editar(item: Webhook): void {
    this.guardado.limpiar();
    this.edicion = { ...item, eventos: Object.fromEntries(item.eventos.map((e) => [e, true])) };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nuevo();
  }

  protected async guardar(): Promise<void> {
    const { id, version, nombre, url, activo } = this.edicion;
    const datos = {
      nombre,
      url,
      activo,
      eventos: this.claves.filter((e) => this.edicion.eventos[e]),
    };
    await this.guardado.ejecutar(async () => {
      if (id) {
        await this.api.put(`/integraciones/webhooks/${id}`, { ...datos, version });
      } else {
        const creado = await this.api.post<{ secreto: string }>('/integraciones/webhooks', datos);
        this.secreto.set(creado.secreto);
      }
      this.edicion = nuevo();
      await this.cargar();
    }, 'Guardado.');
  }

  protected async cambiarSecreto(item: Webhook): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Nuevo secreto para ${item.nombre}`,
      texto: 'Las siguientes entregas se firman con el nuevo secreto.',
      accion: 'Cambiar',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      const { secreto } = await this.api.post<{ secreto: string }>(
        `/integraciones/webhooks/${item.id}/secreto`,
      );
      this.secreto.set(secreto);
    }, 'Secreto cambiado.');
  }
}
