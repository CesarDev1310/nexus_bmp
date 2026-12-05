import { Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, guardarArchivo } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

/** Atención de solicitudes sobre datos personales (HU-073). */
@Component({
  selector: 'app-datos-personales',
  imports: [FormsModule, Campo, Mensajes],
  host: { class: 'block' },
  template: `
    <h2 id="t-personales" class="text-lg font-semibold">Datos personales</h2>
    <app-mensajes [envio]="envio" />
    @if (anonimizado()) {
      <p class="mt-2">Los datos personales de este usuario ya fueron suprimidos.</p>
    }
    <div class="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        class="boton-secundario"
        [disabled]="envio.ocupado()"
        (click)="exportar('xlsx')"
      >
        Descargar sus datos (XLSX)
      </button>
      <button
        type="button"
        class="boton-secundario"
        [disabled]="envio.ocupado()"
        (click)="exportar('csv')"
      >
        Descargar sus datos (CSV)
      </button>
    </div>

    @if (!anonimizado()) {
      <h3 class="mt-4 font-semibold">Suprimir sus datos</h3>
      @if (!inactivo()) {
        <p class="mt-1 text-sm text-slate-600">Disponible después de desactivar al usuario.</p>
      } @else {
        <p class="mt-1 text-sm text-slate-600">
          Reemplaza su nombre y correo por un identificador. Sus solicitudes y la auditoría se
          conservan. No se puede deshacer.
        </p>
        <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="suprimir()" novalidate>
          <app-campo etiqueta="Escriba el correo del usuario" [error]="envio.errorDe('correo')">
            <input
              class="campo"
              type="email"
              name="confirmacion"
              maxlength="254"
              autocomplete="off"
              [(ngModel)]="correo"
            />
          </app-campo>
          <div class="self-end">
            <button type="submit" class="boton-peligro" [disabled]="envio.ocupado() || !correo">
              Suprimir datos
            </button>
          </div>
        </form>
      }
    }
  `,
})
export class DatosPersonales {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly usuarioId = input.required<string>();
  readonly inactivo = input.required<boolean>();
  readonly anonimizado = input.required<boolean>();
  readonly suprimidos = output<void>();

  protected readonly envio = new Envio();
  protected correo = '';

  protected async exportar(formato: 'csv' | 'xlsx'): Promise<void> {
    await this.envio.ejecutar(async () => {
      const { contenido } = await this.api.archivo(
        `/usuarios/${this.usuarioId()}/datos-personales/exportar`,
        { formato },
      );
      guardarArchivo(contenido, `datos-personales.${formato}`);
    });
  }

  protected async suprimir(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Suprimir los datos personales',
      texto: 'Es irreversible: no habrá forma de recuperar el nombre ni el correo.',
      accion: 'Suprimir definitivamente',
    });
    if (!confirmado) return;
    const hecho = await this.envio.ejecutar(
      () =>
        this.api.post(`/usuarios/${this.usuarioId()}/datos-personales/suprimir`, {
          correo: this.correo.trim(),
          irreversible: true,
        }),
      'Datos suprimidos.',
    );
    if (hecho) this.suprimidos.emit();
  }
}
