import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { MarcoPublico } from './marco-publico';

/**
 * Activación de una invitación y restablecimiento (HU-008 y HU-052). El token llega en el
 * fragmento del enlace, que el navegador no envía a ningún servidor.
 */
@Component({
  selector: 'app-definir-password',
  imports: [FormsModule, RouterLink, Campo, Mensajes, MarcoPublico],
  template: `
    <app-marco-publico [titulo]="activacion ? 'Activar su cuenta' : 'Nueva contraseña'">
      <app-mensajes [envio]="envio" />
      @if (listo()) {
        <p role="status" class="tarjeta mt-4">Contraseña guardada. Ya puede ingresar.</p>
      } @else if (!token) {
        <p role="alert" class="tarjeta mt-4">
          El enlace está incompleto. Ábralo desde el correo que recibió.
        </p>
      } @else {
        <form class="mt-4 space-y-4" (ngSubmit)="guardar()" novalidate>
          <app-campo
            etiqueta="Contraseña nueva"
            [obligatorio]="true"
            ayuda="De 12 a 128 caracteres."
            [error]="envio.errorDe('password')"
          >
            <input
              class="campo"
              type="password"
              name="password"
              autocomplete="new-password"
              maxlength="128"
              [(ngModel)]="password"
            />
          </app-campo>
          <app-campo etiqueta="Repita la contraseña" [obligatorio]="true" [error]="distinta()">
            <input
              class="campo"
              type="password"
              name="repetida"
              autocomplete="new-password"
              maxlength="128"
              [(ngModel)]="repetida"
            />
          </app-campo>
          <button type="submit" class="boton-primario w-full" [disabled]="envio.ocupado()">
            Guardar contraseña
          </button>
        </form>
      }
      <p class="mt-4"><a routerLink="/ingresar">Ir al ingreso</a></p>
    </app-marco-publico>
  `,
})
export class DefinirPassword {
  private readonly api = inject(Api);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly activacion = this.ruta.snapshot.data['activacion'] === true;
  protected readonly token = new URLSearchParams(this.ruta.snapshot.fragment ?? '').get('token');
  protected readonly envio = new Envio();
  protected readonly listo = signal(false);
  protected password = '';
  protected repetida = '';
  private intentado = false;

  constructor() {
    // El token no queda en la barra de direcciones ni en el historial.
    const router = inject(Router);
    if (this.token) history.replaceState(history.state, '', router.url.split('#')[0]);
  }

  protected distinta(): string | null {
    return this.intentado && this.password !== this.repetida
      ? 'Las contraseñas no coinciden.'
      : null;
  }

  protected async guardar(): Promise<void> {
    this.intentado = true;
    if (this.distinta()) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(this.activacion ? '/auth/activar' : '/auth/restablecer', {
        token: this.token,
        password: this.password,
      });
      this.listo.set(true);
    });
  }
}
