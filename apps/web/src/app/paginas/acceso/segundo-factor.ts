import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { SesionService } from '../../sesion/sesion.service';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { MarcoPublico } from './marco-publico';

interface Configuracion {
  secreto: string;
  qr: string;
}

/** Alta del segundo factor; los códigos de recuperación se muestran una sola vez (HU-053). */
@Component({
  selector: 'app-segundo-factor',
  imports: [FormsModule, Campo, Mensajes, MarcoPublico],
  template: `
    <app-marco-publico titulo="Configurar el segundo factor">
      <app-mensajes [envio]="envio" />

      @if (codigos(); as lista) {
        <p class="mt-4">
          Guarde estos códigos de recuperación en un lugar seguro. No volverán a mostrarse.
        </p>
        <ul class="tarjeta mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
          @for (codigo of lista; track codigo) {
            <li>{{ codigo }}</li>
          }
        </ul>
        <button type="button" class="boton-primario mt-4 w-full" (click)="continuar()">
          Ya los guardé
        </button>
      } @else if (configuracion(); as datos) {
        <p class="mt-4">Escanee el código con su aplicación de autenticación.</p>
        <img class="mx-auto mt-3 size-48" [src]="datos.qr" alt="Código QR del segundo factor" />
        <p class="mt-3 text-sm">
          Si no puede escanearlo, ingrese esta clave:
          <code class="font-mono break-all" data-testid="secreto">{{ datos.secreto }}</code>
        </p>
        <form class="mt-4 space-y-4" (ngSubmit)="activar()" novalidate>
          <app-campo
            etiqueta="Código de 6 dígitos"
            [obligatorio]="true"
            [error]="envio.errorDe('codigo')"
          >
            <input
              class="campo"
              name="codigo"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [(ngModel)]="codigo"
            />
          </app-campo>
          <button type="submit" class="boton-primario w-full" [disabled]="envio.ocupado()">
            Activar
          </button>
        </form>
      } @else {
        <p class="mt-4">Añade un código temporal a su contraseña para proteger la cuenta.</p>
        <button
          type="button"
          class="boton-primario mt-4 w-full"
          [disabled]="envio.ocupado()"
          (click)="generar()"
        >
          Generar código QR
        </button>
      }
      @if (!codigos()) {
        <button type="button" class="boton-secundario mt-3 w-full" (click)="cerrar()">
          Cerrar sesión
        </button>
      }
    </app-marco-publico>
  `,
})
export class SegundoFactor {
  private readonly api = inject(Api);
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);

  protected readonly envio = new Envio();
  protected readonly configuracion = signal<Configuracion | null>(null);
  protected readonly codigos = signal<string[] | null>(null);
  protected codigo = '';

  protected async generar(): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.configuracion.set(await this.api.post<Configuracion>('/auth/mfa/configuracion')),
    );
  }

  protected async activar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      const { codigos } = await this.api.post<{ codigos: string[] }>('/auth/mfa/activar', {
        codigo: this.codigo.trim(),
      });
      this.codigos.set(codigos);
    });
  }

  protected async continuar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.sesion.consultar();
      await this.router.navigateByUrl('/');
    });
  }

  protected async cerrar(): Promise<void> {
    await this.envio.ejecutar(() => this.sesion.cerrar());
  }
}
