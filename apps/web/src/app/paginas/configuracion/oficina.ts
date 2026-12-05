import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

interface Proveedor {
  id: string;
  nombre: string;
  disponible: boolean;
  revocable: boolean;
}

interface Estado {
  proveedores: Proveedor[];
  conexion: {
    proveedor: string;
    cuenta: string;
    calendario: boolean;
    correo: boolean;
    fechaConexion: string;
    ultimoError: string | null;
  } | null;
}

/** Conexión con Microsoft 365 o Google Workspace (HU-049). */
@Component({
  selector: 'app-oficina',
  imports: [FormsModule, FechaPipe, Campo, Mensajes],
  host: { class: 'block' },
  template: `
    <section class="tarjeta" aria-labelledby="t-oficina">
      <h2 id="t-oficina" class="text-lg font-semibold">Calendario y correo</h2>
      <p class="text-sm text-slate-600">
        Los plazos de tareas y aprobaciones aparecen en el calendario, y los avisos salen desde su
        cuenta.
      </p>
      <app-mensajes [envio]="retorno" />
      <app-mensajes [envio]="envio" />
      @if (estado(); as actual) {
        @if (actual.conexion; as conexion) {
          <p class="mt-3 break-words">
            <strong>{{ nombre(conexion.proveedor) }}</strong> · {{ conexion.cuenta }}
            <span class="block text-sm text-slate-600">
              Conectada el {{ conexion.fechaConexion | fecha: true }} ·
              {{ capacidades(conexion) }}
            </span>
          </p>
          @if (conexion.ultimoError) {
            <p class="mt-1 text-sm text-red-700">
              La última operación falló. Revise el registro de integraciones.
            </p>
          }
          <button
            type="button"
            class="boton-peligro mt-3"
            [disabled]="envio.ocupado()"
            (click)="desconectar()"
          >
            Desconectar
          </button>
        } @else {
          <form class="mt-3 grid gap-3 sm:grid-cols-2" (ngSubmit)="conectar()" novalidate>
            <app-campo etiqueta="Proveedor">
              <select class="campo" name="proveedor" [(ngModel)]="proveedor">
                @for (item of actual.proveedores; track item.id) {
                  <option [value]="item.id" [disabled]="!item.disponible">
                    {{ item.nombre }}{{ item.disponible ? '' : ' (sin configurar)' }}
                  </option>
                }
              </select>
            </app-campo>
            <fieldset>
              <legend class="font-medium">Qué conectar</legend>
              <label class="flex min-h-11 items-center gap-2">
                <input type="checkbox" class="size-5" name="calendario" [(ngModel)]="calendario" />
                Calendario
              </label>
              <label class="flex min-h-11 items-center gap-2">
                <input type="checkbox" class="size-5" name="correo" [(ngModel)]="correo" />
                Correo
              </label>
              @if (envio.errorDe('calendario'); as error) {
                <p class="text-sm text-red-700">{{ error }}</p>
              }
            </fieldset>
            <div class="sm:col-span-2">
              <button
                type="submit"
                class="boton-primario"
                [disabled]="envio.ocupado() || !hayDisponible()"
              >
                Conectar
              </button>
              @if (!hayDisponible()) {
                <p class="mt-1 text-sm text-slate-600">
                  La plataforma todavía no tiene configurado ningún proveedor.
                </p>
              }
            </div>
          </form>
        }
      }
    </section>
  `,
})
export class Oficina {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly envio = new Envio();
  protected readonly retorno = new Envio();
  protected readonly estado = signal<Estado | null>(null);
  protected proveedor = 'microsoft';
  protected calendario = true;
  protected correo = false;

  constructor() {
    void this.iniciar();
  }

  protected nombre(id: string): string {
    return this.estado()?.proveedores.find((p) => p.id === id)?.nombre ?? id;
  }

  protected capacidades({ calendario, correo }: { calendario: boolean; correo: boolean }): string {
    return [calendario ? 'Calendario' : '', correo ? 'Correo' : ''].filter(Boolean).join(' y ');
  }

  protected hayDisponible(): boolean {
    return this.estado()?.proveedores.some((p) => p.disponible) ?? false;
  }

  /** Al volver del proveedor, la dirección trae el código y el estado. */
  private async iniciar(): Promise<void> {
    const { code, state, error } = this.ruta.snapshot.queryParams;
    if (code || error) {
      // El código se usa una vez: no debe quedar en la barra de direcciones ni en el historial.
      await this.router.navigate([], { relativeTo: this.ruta, queryParams: {}, replaceUrl: true });
    }
    if (code) {
      await this.retorno.ejecutar(
        () =>
          this.api.post('/integraciones/oficina/retorno', { estado: state ?? '', codigo: code }),
        'Cuenta conectada.',
      );
    } else if (error) {
      this.retorno.fallo.set({
        estado: 0,
        codigo: '',
        mensaje: 'El proveedor no autorizó la conexión.',
        campo: null,
      });
    }
    await this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    const estado = await this.api.get<Estado>('/integraciones/oficina');
    this.estado.set(estado);
    this.proveedor = estado.proveedores.find((p) => p.disponible)?.id ?? this.proveedor;
  }

  protected async conectar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      const { url } = await this.api.post<{ url: string }>('/integraciones/oficina/autorizacion', {
        proveedor: this.proveedor,
        calendario: this.calendario,
        correo: this.correo,
      });
      window.location.assign(url);
    });
  }

  protected async desconectar(): Promise<void> {
    const conexion = this.estado()?.conexion;
    if (!conexion) return;
    const revocable = this.estado()?.proveedores.find(
      (p) => p.id === conexion.proveedor,
    )?.revocable;
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Desconectar la cuenta',
      texto: revocable
        ? 'Se revocan los permisos y NEXUS deja de usar la cuenta.'
        : 'NEXUS borra sus tokens. Quite además el permiso en los ajustes de su cuenta.',
      accion: 'Desconectar',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      await this.api.delete('/integraciones/oficina');
      await this.cargar();
    }, 'Cuenta desconectada.');
  }
}
