import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { Secreto } from './secreto';

export const ALCANCES: Record<string, string> = {
  'solicitudes.consultar': 'Consultar solicitudes',
  'tareas.consultar': 'Consultar tareas',
  'tareas.crear': 'Crear tareas',
  'inventario.consultar': 'Consultar existencias',
};

export interface Credencial {
  id: string;
  nombre: string;
  terminacion: string;
  alcances: string[];
  limiteMinuto: number;
  venceEl: string;
  estado: string;
  ultimoUso: string | null;
}

const nueva = () => ({
  nombre: '',
  alcances: {} as Record<string, boolean>,
  limiteMinuto: 60,
  venceEl: '',
});

/** Credenciales de la API (HU-048 y HU-069). */
@Component({
  selector: 'app-credenciales',
  imports: [FormsModule, FechaPipe, Campo, Mensajes, Secreto],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-credenciales">
      <h2 id="t-credenciales" class="text-lg font-semibold">Credenciales de la API</h2>
      <p class="text-sm text-slate-600">
        Cada una actúa en su nombre, solo con los permisos que le conceda.
      </p>
      <app-mensajes [envio]="envio" />
      @if (clave(); as valor) {
        <app-secreto titulo="Clave de la API" [valor]="valor" (cerrar)="clave.set(null)" />
      }

      <ul class="mt-2 divide-y divide-slate-200">
        @for (item of lista(); track item.id) {
          <li class="py-2 break-words">
            <strong>{{ item.nombre }}</strong> · {{ item.estado }} · termina en
            {{ item.terminacion }}
            <span class="block text-sm text-slate-600">
              {{ nombres(item.alcances) }} · {{ item.limiteMinuto }} por minuto · vence
              {{ dia(item.venceEl) }} ·
              {{ item.ultimoUso ? 'último uso ' + (item.ultimoUso | fecha: true) : 'sin uso' }}
            </span>
            @if (item.estado !== 'Revocada') {
              <span class="mt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-label]="'Rotar ' + item.nombre"
                  (click)="rotar(item)"
                >
                  Rotar
                </button>
                <button
                  type="button"
                  class="boton-peligro"
                  [attr.aria-label]="'Revocar ' + item.nombre"
                  (click)="revocar(item)"
                >
                  Revocar
                </button>
              </span>
            }
          </li>
        } @empty {
          <li class="py-2">No hay credenciales.</li>
        }
      </ul>

      <h3 class="mt-4 font-semibold">Nueva credencial</h3>
      <app-mensajes [envio]="creacion" />
      <form class="mt-2 grid gap-3 sm:grid-cols-3" (ngSubmit)="crear()" novalidate>
        <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="creacion.errorDe('nombre')">
          <input class="campo" name="nombre" maxlength="150" [(ngModel)]="datos.nombre" />
        </app-campo>
        <app-campo
          etiqueta="Llamadas por minuto"
          [obligatorio]="true"
          [error]="creacion.errorDe('limiteMinuto')"
        >
          <input
            type="number"
            class="campo"
            min="1"
            max="600"
            name="limiteMinuto"
            [(ngModel)]="datos.limiteMinuto"
          />
        </app-campo>
        <app-campo etiqueta="Vence el" [obligatorio]="true" [error]="creacion.errorDe('venceEl')">
          <input type="date" class="campo" name="venceEl" [(ngModel)]="datos.venceEl" />
        </app-campo>
        <fieldset class="sm:col-span-3">
          <legend class="font-medium">Alcances</legend>
          @for (alcance of claves; track alcance) {
            <label class="mr-4 inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                class="size-6"
                [name]="alcance"
                [(ngModel)]="datos.alcances[alcance]"
              />
              {{ alcances[alcance] }}
            </label>
          }
          @if (creacion.errorDe('alcances'); as error) {
            <p class="text-sm text-red-700">{{ error }}</p>
          }
        </fieldset>
        <div>
          <button type="submit" class="boton-primario" [disabled]="creacion.ocupado()">
            Crear credencial
          </button>
        </div>
      </form>
    </section>
  `,
})
export class Credenciales {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  /** Para que el registro de abajo pueda filtrar por credencial. */
  readonly cargadas = output<Credencial[]>();

  protected readonly envio = new Envio();
  protected readonly creacion = new Envio();
  protected readonly lista = signal<Credencial[]>([]);
  protected readonly clave = signal<string | null>(null);
  protected readonly alcances = ALCANCES;
  protected readonly claves = Object.keys(ALCANCES);
  protected datos = nueva();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  protected nombres(alcances: string[]): string {
    return alcances.map((a) => ALCANCES[a] ?? a).join(', ');
  }

  /** Una fecha sin hora, sin pasarla por la zona horaria. */
  protected dia(fecha: string): string {
    return fecha.split('-').reverse().join('/');
  }

  private async cargar(): Promise<void> {
    const lista = await this.api.get<Credencial[]>('/integraciones/credenciales');
    this.lista.set(lista);
    this.cargadas.emit(lista);
  }

  protected async crear(): Promise<void> {
    await this.creacion.ejecutar(async () => {
      const { clave } = await this.api.post<{ clave: string }>('/integraciones/credenciales', {
        ...this.datos,
        alcances: this.claves.filter((a) => this.datos.alcances[a]),
      });
      this.clave.set(clave);
      this.datos = nueva();
      await this.cargar();
    }, 'Credencial creada.');
  }

  protected async rotar(item: Credencial): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Rotar ${item.nombre}`,
      texto: 'La clave actual deja de funcionar de inmediato.',
      accion: 'Rotar',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      const { clave } = await this.api.post<{ clave: string }>(
        `/integraciones/credenciales/${item.id}/rotacion`,
      );
      this.clave.set(clave);
      await this.cargar();
    }, 'Credencial rotada.');
  }

  protected async revocar(item: Credencial): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Revocar ${item.nombre}`,
      texto: 'Quien la use dejará de tener acceso. No se puede deshacer.',
      accion: 'Revocar',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(`/integraciones/credenciales/${item.id}/revocacion`);
      await this.cargar();
    }, 'Credencial revocada.');
  }
}
