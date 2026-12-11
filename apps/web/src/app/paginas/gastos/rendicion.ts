import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import { sumaDe } from '../compras/montos';
import { dia, type DetalleRendicion, type Gasto } from './modelos';

/** Los gastos que se incluyen en una rendición en borrador (HU-032 CA1). */
@Component({
  selector: 'app-seleccion-gastos',
  imports: [Mensajes],
  host: { class: 'block' },
  template: `
    <app-mensajes [envio]="envio" />
    @if (rendibles(); as lista) {
      <ul class="divide-y divide-slate-200 rounded-md border border-slate-300 bg-white">
        @for (gasto of lista; track gasto.id) {
          <li class="px-3">
            <label class="flex min-h-11 items-start gap-2 py-2">
              <input
                type="checkbox"
                class="mt-1 size-6 shrink-0"
                [checked]="seleccion().includes(gasto.id)"
                (change)="alternar(gasto.id, $event)"
              />
              <span class="min-w-0 break-words">
                {{ gasto.asunto || 'Sin asunto' }}
                <span class="block text-sm text-slate-600">
                  {{ fecha(gasto.fecha) }} · {{ gasto.proveedor ?? 'Sin proveedor' }} ·
                  {{ gasto.numeroComprobante ?? 'Sin comprobante' }}
                  @if (gasto.importeBase) {
                    · {{ moneda() }} {{ gasto.importeBase }}
                  }
                </span>
              </span>
            </label>
          </li>
        } @empty {
          <li class="px-3 py-2">No tiene gastos en borrador para rendir.</li>
        }
      </ul>
      <p class="mt-2">
        Total seleccionado:
        <strong data-testid="total-rendicion">{{ moneda() }} {{ total() }}</strong>
      </p>
    }
    <p class="mt-1 text-sm">
      <a routerLink="/gastos">Registrar un gasto nuevo</a>
    </p>
  `,
})
export class SeleccionGastos {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  readonly rendicionId = input<string>();
  /** Identificadores elegidos. */
  readonly seleccion = input.required<string[]>();
  readonly cambio = output<string[]>();

  protected readonly envio = new Envio();
  protected readonly rendibles = signal<Gasto[] | null>(null);
  protected readonly fecha = dia;
  protected readonly moneda = computed(() => this.acceso.empresa()?.moneda ?? '');

  constructor() {
    effect(() => {
      const rendicionId = this.rendicionId();
      untracked(() => {
        void this.envio.ejecutar(async () =>
          this.rendibles.set(await this.api.get<Gasto[]>('/gastos/rendibles', { rendicionId })),
        );
      });
    });
  }

  protected total(): string {
    return sumaDe(
      (this.rendibles() ?? [])
        .filter((g) => this.seleccion().includes(g.id))
        .map((g) => g.importeBase ?? '0'),
    );
  }

  protected alternar(id: string, evento: Event): void {
    const marcado = (evento.target as HTMLInputElement).checked;
    const otros = this.seleccion().filter((g) => g !== id);
    this.cambio.emit(marcado ? [...otros, id] : otros);
  }
}

/** Los gastos de una rendición ya guardada, para quien la lee o la decide. */
@Component({
  selector: 'app-gastos-de-rendicion',
  imports: [RouterLink, Mensajes],
  host: { class: 'block' },
  template: `
    <app-mensajes [envio]="envio" />
    @if (datos(); as rendicion) {
      <ul class="divide-y divide-slate-200">
        @for (gasto of rendicion.gastos; track gasto.id) {
          <li class="py-2 break-words">
            <a [routerLink]="['/solicitudes', gasto.id]">
              {{ gasto.codigo ?? 'Borrador' }} · {{ gasto.asunto || 'Sin asunto' }}
            </a>
            <span class="block text-sm text-slate-600">
              {{ gasto.estado }} · {{ fecha(gasto.fecha) }} · {{ gasto.proveedor }} ·
              {{ gasto.numeroComprobante }} · {{ rendicion.moneda }} {{ gasto.importeBase }}
            </span>
          </li>
        } @empty {
          <li class="py-2">Sin gastos.</li>
        }
      </ul>
      <p>
        Total vigente:
        <strong data-testid="total-rendicion">{{ rendicion.moneda }} {{ rendicion.total }}</strong>
      </p>
    }
  `,
})
export class GastosDeRendicion {
  private readonly api = inject(Api);

  readonly rendicionId = input.required<string>();
  /** Cambia con cada versión de la solicitud, para volver a leer. */
  readonly version = input(0);

  protected readonly envio = new Envio();
  protected readonly datos = signal<DetalleRendicion | null>(null);
  protected readonly fecha = dia;

  constructor() {
    effect(() => {
      const id = this.rendicionId();
      this.version();
      untracked(() => {
        void this.envio.ejecutar(async () =>
          this.datos.set(await this.api.get<DetalleRendicion>(`/gastos/rendiciones/${id}`)),
        );
      });
    });
  }
}
