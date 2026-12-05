import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import type { Plan } from './planes';

interface Movimiento {
  accion: 'alta' | 'renovacion' | 'cambio' | 'suspension' | 'cancelacion';
  plan: string;
  inicio: string;
  fin: string;
  fecha: string;
}

const MOVIMIENTOS: Record<Movimiento['accion'], string> = {
  alta: 'Alta',
  renovacion: 'Renovación',
  cambio: 'Cambio de plan',
  suspension: 'Suspensión',
  cancelacion: 'Cancelación',
};

interface Suscripcion {
  id: string;
  planId: string | null;
  plan: string;
  inicio: string;
  fin: string;
  estado: 'Activa' | 'Por vencer' | 'Vencida' | 'Suspendida' | 'Cancelada';
  version: number;
}

/** Los días llegan sin hora: convertirlos a fecha los movería según la zona del equipo. */
const dia = (valor: string): string => valor.split('-').reverse().join('/');

/** Plan contratado, vigencia e historial (HU-007 y HU-050). */
@Component({
  selector: 'app-suscripcion',
  imports: [FormsModule, RouterLink, Campo, FechaPipe, Mensajes],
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
      @if (actual.estado !== 'Cancelada') {
        <form class="mt-3 flex flex-wrap items-end gap-3" (ngSubmit)="cambiarPlan(actual)">
          <app-campo etiqueta="Cambiar a otro plan" [error]="envio.errorDe('planId')">
            <select class="campo" name="otroPlan" [(ngModel)]="otroPlan">
              <option value="">Elija un plan</option>
              @for (plan of disponibles(); track plan.id) {
                @if (plan.id !== actual.planId) {
                  <option [value]="plan.id">{{ plan.nombre }}</option>
                }
              }
            </select>
          </app-campo>
          <button type="submit" class="boton-secundario" [disabled]="envio.ocupado() || !otroPlan">
            Cambiar plan
          </button>
        </form>
      }
      @if (excesos().length > 0) {
        <div class="mt-3 rounded-md border border-amber-600 bg-amber-50 p-3" role="alert">
          <p class="font-semibold">El consumo actual excede el nuevo plan:</p>
          <ul class="list-disc pl-5">
            @for (aviso of excesos(); track aviso) {
              <li>{{ aviso }}</li>
            }
          </ul>
          <p class="text-sm">Nada se desactiva solo; las altas nuevas quedan bloqueadas.</p>
        </div>
      }
    } @else if (cargada()) {
      <p class="mt-2">No hay una suscripción vigente.</p>
      <form class="mt-2 grid gap-3 sm:grid-cols-3" (ngSubmit)="registrar()" novalidate>
        <app-campo etiqueta="Plan" [obligatorio]="true" [error]="envio.errorDe('planId')">
          <select class="campo" name="planId" [(ngModel)]="nueva.planId">
            <option value="">Elija un plan</option>
            @for (plan of disponibles(); track plan.id) {
              <option [value]="plan.id">{{ plan.nombre }}</option>
            }
          </select>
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
      @if (disponibles().length === 0) {
        <p class="mt-2">
          Primero <a routerLink="/plataforma/planes">cree un plan en el catálogo</a>.
        </p>
      }
    }

    @if (historial().length > 0) {
      <h3 class="mt-4 font-semibold">Historial</h3>
      <ul class="list-disc pl-5">
        @for (movimiento of historial(); track $index) {
          <li class="break-words">
            {{ movimiento.fecha | fecha }} · {{ nombreMovimiento(movimiento) }} ·
            {{ movimiento.plan }} · hasta {{ fecha(movimiento.fin) }}
          </li>
        }
      </ul>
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
  protected readonly disponibles = signal<Plan[]>([]);
  protected readonly historial = signal<Movimiento[]>([]);
  protected readonly excesos = signal<string[]>([]);
  protected readonly fecha = dia;
  protected nueva = { planId: '', inicio: '', fin: '' };
  protected nuevoFin = '';
  protected otroPlan = '';

  ngOnInit(): void {
    void this.envio.ejecutar(() => this.cargar());
  }

  private ruta(resto = ''): string {
    return `/plataforma/empresas/${this.empresaId()}/suscripciones${resto}`;
  }

  protected nombreMovimiento(movimiento: Movimiento): string {
    return MOVIMIENTOS[movimiento.accion];
  }

  private async cargar(): Promise<void> {
    const [suscripciones, planes, historial] = await Promise.all([
      this.api.get<Suscripcion[]>(this.ruta()),
      this.api.get<Plan[]>('/plataforma/planes'),
      this.api.get<Movimiento[]>(this.ruta('/historial')),
    ]);
    this.todas.set(suscripciones);
    this.disponibles.set(planes.filter((p) => p.activo));
    this.historial.set(historial);
    this.cargada.set(true);
  }

  protected async cambiarPlan(actual: Suscripcion): Promise<void> {
    this.excesos.set([]);
    await this.envio.ejecutar(async () => {
      const { avisos } = await this.api.post<{ avisos: string[] }>(
        this.ruta(`/${actual.id}/plan`),
        { version: actual.version, planId: this.otroPlan },
      );
      this.excesos.set(avisos);
      this.otroPlan = '';
      await this.cargar();
    }, 'Plan cambiado.');
  }

  protected async registrar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(this.ruta(), this.nueva);
      this.nueva = { planId: '', inicio: '', fin: '' };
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
