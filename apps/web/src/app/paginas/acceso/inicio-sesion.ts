import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Envio } from '../../nucleo/envio';
import { SesionService } from '../../sesion/sesion.service';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { MarcoPublico } from './marco-publico';

/** Ingreso y, si la cuenta lo tiene, el segundo factor (HU-001 y HU-053). */
@Component({
  selector: 'app-inicio-sesion',
  imports: [FormsModule, RouterLink, Campo, Mensajes, MarcoPublico],
  template: `
    <app-marco-publico [titulo]="desafio() ? 'Verificación en dos pasos' : 'Ingresar a NEXUS'">
      @if (sesion.aviso(); as aviso) {
        <p role="status" class="mt-4 rounded-md border border-amber-600 bg-amber-50 p-3">
          {{ aviso }}
        </p>
      }
      <app-mensajes [envio]="envio" />

      @if (!desafio()) {
        <form class="mt-4 space-y-4" (ngSubmit)="ingresar()" novalidate>
          <app-campo etiqueta="Correo" [obligatorio]="true" [error]="falta(correo, 'su correo')">
            <input
              class="campo"
              type="email"
              name="correo"
              autocomplete="username"
              maxlength="254"
              [(ngModel)]="correo"
            />
          </app-campo>
          <app-campo
            etiqueta="Contraseña"
            [obligatorio]="true"
            [error]="falta(password, 'su contraseña')"
          >
            <input
              class="campo"
              type="password"
              name="password"
              autocomplete="current-password"
              maxlength="128"
              [(ngModel)]="password"
            />
          </app-campo>
          <button type="submit" class="boton-primario w-full" [disabled]="envio.ocupado()">
            {{ envio.ocupado() ? 'Ingresando…' : 'Ingresar' }}
          </button>
          <p><a routerLink="/recuperar">Olvidé mi contraseña</a></p>
          <p class="text-sm text-slate-600">Los campos con * son obligatorios.</p>
        </form>
      } @else {
        <form class="mt-4 space-y-4" (ngSubmit)="verificar()" novalidate>
          <app-campo
            etiqueta="Código"
            [obligatorio]="true"
            ayuda="Los 6 dígitos de su aplicación, o un código de recuperación."
            [error]="falta(codigo, 'el código')"
          >
            <input
              class="campo"
              name="codigo"
              autocomplete="one-time-code"
              maxlength="20"
              [(ngModel)]="codigo"
            />
          </app-campo>
          <button type="submit" class="boton-primario w-full" [disabled]="envio.ocupado()">
            Verificar
          </button>
          <button type="button" class="boton-secundario w-full" (click)="volver()">Volver</button>
        </form>
      }
    </app-marco-publico>
  `,
})
export class InicioSesion {
  protected readonly sesion = inject(SesionService);
  protected readonly envio = new Envio();
  protected readonly desafio = signal<string | null>(null);
  protected correo = '';
  protected password = '';
  protected codigo = '';
  private intentado = false;

  protected falta(valor: string, que: string): string | null {
    return this.intentado && !valor.trim() ? `Ingrese ${que}.` : null;
  }

  protected async ingresar(): Promise<void> {
    this.intentado = true;
    if (!this.correo.trim() || !this.password) return;
    await this.envio.ejecutar(async () => {
      this.desafio.set(await this.sesion.iniciar(this.correo.trim(), this.password));
      this.intentado = false;
    });
  }

  protected async verificar(): Promise<void> {
    this.intentado = true;
    const desafio = this.desafio();
    if (!desafio || !this.codigo.trim()) return;
    await this.envio.ejecutar(() => this.sesion.verificar(desafio, this.codigo.trim()));
  }

  protected volver(): void {
    this.desafio.set(null);
    this.codigo = '';
    this.password = '';
    this.intentado = false;
    this.envio.limpiar();
  }
}
