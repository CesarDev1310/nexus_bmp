import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { MarcoPublico } from './marco-publico';

/** Pide el enlace de recuperación (HU-052). La respuesta no dice si el correo existe. */
@Component({
  selector: 'app-recuperar',
  imports: [FormsModule, RouterLink, Campo, Mensajes, MarcoPublico],
  template: `
    <app-marco-publico titulo="Recuperar contraseña">
      <app-mensajes [envio]="envio" />
      @if (enviado()) {
        <p role="status" class="tarjeta mt-4">
          Si el correo corresponde a una cuenta activa, recibirá un enlace en unos minutos.
        </p>
      } @else {
        <form class="mt-4 space-y-4" (ngSubmit)="pedir()" novalidate>
          <app-campo etiqueta="Correo" [obligatorio]="true" [error]="envio.errorDe('correo')">
            <input
              class="campo"
              type="email"
              name="correo"
              autocomplete="username"
              maxlength="254"
              [(ngModel)]="correo"
            />
          </app-campo>
          <button type="submit" class="boton-primario w-full" [disabled]="envio.ocupado()">
            Enviar enlace
          </button>
        </form>
      }
      <p class="mt-4"><a routerLink="/ingresar">Volver al ingreso</a></p>
    </app-marco-publico>
  `,
})
export class Recuperar {
  private readonly api = inject(Api);
  protected readonly envio = new Envio();
  protected readonly enviado = signal(false);
  protected correo = '';

  protected async pedir(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post('/auth/recuperar', { correo: this.correo.trim() });
      this.enviado.set(true);
    });
  }
}
