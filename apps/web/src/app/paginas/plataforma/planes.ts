import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Modulo } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { NOMBRE_MODULO } from '../../nucleo/modulos';
import { tamanoLegible } from '../../nucleo/tamano';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

export interface Plan {
  id: string;
  nombre: string;
  maxUsuarios: number | null;
  maxAlmacenamientoMb: number | null;
  modulos: Modulo[];
  activo: boolean;
  precio: number | null;
  moneda: string | null;
  meses: number;
  version: number;
}

const planNuevo = () => ({
  nombre: '',
  maxUsuarios: null as number | null,
  maxAlmacenamientoMb: null as number | null,
  modulos: ['configuracion'] as Modulo[],
  activo: true,
  precio: null as number | null,
  moneda: null as string | null,
  meses: 12,
});

/** Catálogo de planes y sus límites (HU-050). */
@Component({
  selector: 'app-planes',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <h1 class="titulo">Planes</h1>
    <app-mensajes [envio]="envio" />

    <section class="tarjeta mt-4" aria-labelledby="t-plan">
      <h2 id="t-plan" class="text-lg font-semibold">
        {{ editando() ? 'Editar plan' : 'Nuevo plan' }}
      </h2>
      @if (editando()) {
        <p class="text-sm text-slate-600">
          Los nuevos límites rigen también para las empresas que ya contratan el plan.
        </p>
      }
      <form class="mt-3 grid gap-3 sm:grid-cols-3" (ngSubmit)="guardar()" novalidate>
        <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="envio.errorDe('nombre')">
          <input class="campo" name="nombre" maxlength="150" [(ngModel)]="datos.nombre" />
        </app-campo>
        <app-campo
          etiqueta="Máximo de usuarios"
          ayuda="Vacío: sin límite."
          [error]="envio.errorDe('maxUsuarios')"
        >
          <input
            class="campo"
            type="number"
            name="maxUsuarios"
            min="1"
            [(ngModel)]="datos.maxUsuarios"
          />
        </app-campo>
        <app-campo
          etiqueta="Almacenamiento (MB)"
          ayuda="Vacío: sin límite."
          [error]="envio.errorDe('maxAlmacenamientoMb')"
        >
          <input
            class="campo"
            type="number"
            name="maxAlmacenamientoMb"
            min="1"
            [(ngModel)]="datos.maxAlmacenamientoMb"
          />
        </app-campo>
        <app-campo
          etiqueta="Precio de la renovación"
          ayuda="Vacío: el plan no se paga en línea."
          [error]="envio.errorDe('precio')"
        >
          <input
            class="campo"
            type="number"
            name="precio"
            min="0"
            step="0.01"
            [(ngModel)]="datos.precio"
          />
        </app-campo>
        <app-campo etiqueta="Moneda" [error]="envio.errorDe('moneda')">
          <select class="campo" name="moneda" [(ngModel)]="datos.moneda">
            <option [ngValue]="null">Sin precio</option>
            <option value="PEN">PEN (soles)</option>
            <option value="USD">USD (dólares)</option>
          </select>
        </app-campo>
        <app-campo etiqueta="Meses que cubre un pago" [error]="envio.errorDe('meses')">
          <input
            class="campo"
            type="number"
            name="meses"
            min="1"
            max="36"
            [(ngModel)]="datos.meses"
          />
        </app-campo>
        <fieldset class="min-w-0 sm:col-span-3">
          <legend class="font-medium">Módulos incluidos</legend>
          <div class="mt-1 flex flex-wrap gap-x-4">
            @for (modulo of todos; track modulo) {
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  [checked]="datos.modulos.includes(modulo)"
                  [disabled]="modulo === 'configuracion'"
                  (change)="alternar(modulo)"
                />
                {{ nombre(modulo) }}
              </label>
            }
          </div>
          @if (envio.errorDe('modulos'); as error) {
            <p class="text-sm text-red-700">{{ error }}</p>
          }
        </fieldset>
        <label class="flex min-h-11 items-center gap-2 sm:col-span-3">
          <input type="checkbox" name="activo" [(ngModel)]="datos.activo" />
          Disponible para nuevas suscripciones
        </label>
        <div class="flex flex-wrap gap-2 sm:col-span-3">
          <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
            {{ editando() ? 'Guardar cambios' : 'Crear plan' }}
          </button>
          @if (editando()) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>
    </section>

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (plan of planes(); track plan.id) {
        <li class="flex flex-wrap items-start justify-between gap-3 py-2">
          <div class="min-w-0 break-words">
            <p class="font-semibold">
              {{ plan.nombre }}
              @if (!plan.activo) {
                <span class="font-normal text-slate-600">· Retirado</span>
              }
            </p>
            <p class="text-sm">{{ resumen(plan) }}</p>
            <p class="text-sm text-slate-600">{{ incluidos(plan) }}</p>
          </div>
          <button type="button" class="boton-secundario" (click)="editar(plan)">
            Editar<span class="sr-only"> {{ plan.nombre }}</span>
          </button>
        </li>
      } @empty {
        <li>Todavía no hay planes.</li>
      }
    </ul>
  `,
})
export class Planes {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly planes = signal<Plan[]>([]);
  protected readonly editando = signal<Plan | null>(null);
  protected readonly todos = Object.keys(NOMBRE_MODULO) as Modulo[];
  protected datos = planNuevo();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  protected nombre(modulo: Modulo): string {
    return NOMBRE_MODULO[modulo];
  }

  protected resumen(plan: Plan): string {
    const usuarios = plan.maxUsuarios ? `${plan.maxUsuarios} usuarios` : 'Usuarios sin límite';
    const espacio = plan.maxAlmacenamientoMb
      ? tamanoLegible(plan.maxAlmacenamientoMb * 1024 * 1024)
      : 'sin límite';
    const precio =
      plan.precio !== null && plan.moneda
        ? ` · ${plan.moneda} ${plan.precio.toFixed(2)} por ${plan.meses} meses`
        : '';
    return `${usuarios} · Almacenamiento: ${espacio}${precio}`;
  }

  protected incluidos(plan: Plan): string {
    return plan.modulos.map((m) => NOMBRE_MODULO[m]).join(', ');
  }

  protected alternar(modulo: Modulo): void {
    this.datos.modulos = this.datos.modulos.includes(modulo)
      ? this.datos.modulos.filter((m) => m !== modulo)
      : [...this.datos.modulos, modulo];
  }

  protected editar(plan: Plan): void {
    this.envio.limpiar();
    this.editando.set(plan);
    const { nombre, maxUsuarios, maxAlmacenamientoMb, modulos, activo, precio, moneda, meses } =
      plan;
    this.datos = {
      nombre,
      maxUsuarios,
      maxAlmacenamientoMb,
      modulos: [...modulos],
      activo,
      precio,
      moneda,
      meses,
    };
  }

  protected descartar(): void {
    this.editando.set(null);
    this.datos = planNuevo();
    this.envio.limpiar();
  }

  protected async guardar(): Promise<void> {
    const actual = this.editando();
    // El precio y la moneda van juntos: sin precio no hay moneda, y con precio la omitida es soles.
    const precio = this.datos.precio;
    const cuerpo = {
      ...this.datos,
      precio,
      moneda: precio === null ? null : (this.datos.moneda ?? 'PEN'),
    };
    await this.envio.ejecutar(
      async () => {
        if (actual) {
          await this.api.put(`/plataforma/planes/${actual.id}`, {
            ...cuerpo,
            version: actual.version,
          });
        } else {
          await this.api.post('/plataforma/planes', cuerpo);
        }
        this.editando.set(null);
        this.datos = planNuevo();
        await this.cargar();
      },
      actual ? 'Plan actualizado.' : 'Plan creado.',
    );
  }

  private async cargar(): Promise<void> {
    this.planes.set(await this.api.get<Plan[]>('/plataforma/planes'));
  }
}
