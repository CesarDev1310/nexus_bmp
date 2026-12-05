import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

interface Suscripcion {
  id: string;
  plan: string;
  inicio: string;
  fin: string;
  estado: 'Activa' | 'Por vencer' | 'Vencida' | 'Suspendida' | 'Cancelada';
  version: number;
}

/** Los días llegan sin hora: convertirlos a fecha los movería según la zona del equipo. */
const dia = (valor: string): string => valor.split('-').reverse().join('/');

/** Plan contratado y vigencia (HU-007). */
@Component({
  selector: 'app-suscripcion',
  imports: [FormsModule, Campo, Mensajes],
  host: { class: 'block' },
  template: `
    <h2 id="t-suscripcion" class="text-lg font-semibold">Suscripción</h2>
    <app-mensajes [envio]="envio" />

    @if (vigente(); as actual) {
      <p class="mt-2 break-words">
        <strong>{{ actual.plan }}</strong> · {{ fecha(actual.inicio) }} a {{ fecha(actual.fin) }} ·
        Estado: <strong>{{ actual.estado }}</strong>
      </p>
      <div class="mt-2 flex flex-wrap items-end gap-3">
        @if (actual.estado !== 'Activa') {
          <app-campo etiqueta="Nueva fecha de fin" [error]="envio.errorDe('fin')">
            <input class="campo" type="date" name="nuevoFin" [(ngModel)]="nuevoFin" />
          </app-campo>
          <button
            type="button"
            class="boton-primario"
            [disabled]="envio.ocupado() || !nuevoFin"
            (click)="renovar(actual)"
          >
            {{ actual.estado === 'Suspendida' ? 'Reactivar' : 'Renovar' }}
          </button>
        }
        @if (actual.estado === 'Activa' || actual.estado === 'Por vencer') {
          <button type="button" class="boton-secundario" (click)="cambiar(actual, 'suspender')">
            Suspender suscripción
          </button>
        }
        <button type="button" class="boton-peligro" (click)="cambiar(actual, 'cancelar')">
          Cancelar suscripción
        </button>
      </div>
    } @else if (cargada()) {
      <p class="mt-2">No hay una suscripción vigente.</p>
      <form class="mt-2 grid gap-3 sm:grid-cols-3" (ngSubmit)="registrar()" novalidate>
        <app-campo etiqueta="Plan" [obligatorio]="true" [error]="envio.errorDe('plan')">
          <input class="campo" name="plan" maxlength="150" [(ngModel)]="nueva.plan" />
        </app-campo>
        <app-campo etiqueta="Inicio" [obligatorio]="true" [error]="envio.errorDe('inicio')">
          <input class="campo" type="date" name="inicio" [(ngModel)]="nueva.inicio" />
        </app-campo>
        <app-campo etiqueta="Fin" [obligatorio]="true" [error]="envio.errorDe('fin')">
          <input class="campo" type="date" name="fin" [(ngModel)]="nueva.fin" />
        </app-campo>
        <div>
          <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
            Registrar suscripción
          </button>
        </div>
      </form>
    }

    @if (anteriores().length > 0) {
      <h3 class="mt-4 font-semibold">Anteriores</h3>
      <ul class="list-disc pl-5">
        @for (item of anteriores(); track item.id) {
          <li class="break-words">
            {{ item.plan }} · {{ fecha(item.inicio) }} a {{ fecha(item.fin) }} · {{ item.estado }}
          </li>
        }
      </ul>
    }
  `,
})
export class Suscripciones implements OnInit {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  readonly empresaId = input.required<string>();

  protected readonly envio = new Envio();
  protected readonly cargada = signal(false);
  private readonly todas = signal<Suscripcion[]>([]);
  protected readonly vigente = computed(
    () => this.todas().find((s) => s.estado !== 'Cancelada') ?? null,
  );
  protected readonly anteriores = computed(() =>
    this.todas().filter((s) => s.estado === 'Cancelada'),
  );
  protected readonly fecha = dia;
  protected nueva = { plan: '', inicio: '', fin: '' };
  protected nuevoFin = '';

  ngOnInit(): void {
    void this.envio.ejecutar(() => this.cargar());
  }

  private ruta(resto = ''): string {
    return `/plataforma/empresas/${this.empresaId()}/suscripciones${resto}`;
  }

  private async cargar(): Promise<void> {
    this.todas.set(await this.api.get<Suscripcion[]>(this.ruta()));
    this.cargada.set(true);
  }

  protected async registrar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(this.ruta(), this.nueva);
      this.nueva = { plan: '', inicio: '', fin: '' };
      await this.cargar();
    }, 'Suscripción registrada.');
  }

  protected async renovar(actual: Suscripcion): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(this.ruta(`/${actual.id}/renovar`), {
        version: actual.version,
        fin: this.nuevoFin,
      });
      this.nuevoFin = '';
      await this.cargar();
    }, 'Suscripción renovada.');
  }

  protected async cambiar(actual: Suscripcion, accion: 'suspender' | 'cancelar'): Promise<void> {
    const texto = accion === 'suspender' ? 'Suspender' : 'Cancelar';
    const confirmado = await this.confirmacion.pedir({
      titulo: `${texto} la suscripción`,
      texto:
        accion === 'cancelar'
          ? 'Una suscripción cancelada no puede reactivarse. La empresa no cambia de estado.'
          : 'La empresa no cambia de estado.',
      accion: texto,
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(this.ruta(`/${actual.id}/${accion}`), { version: actual.version });
      await this.cargar();
    }, 'Listo.');
  }
}
