import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../nucleo/acceso.service';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { SesionService } from '../sesion/sesion.service';
import { Campo } from '../ui/campo';
import { Mensajes } from '../ui/mensajes';
import { Delegaciones } from './delegaciones';
import { PreferenciasAviso } from './preferencias-aviso';

interface Perfil {
  nombres: string;
  apellidos: string;
  correo: string;
  mfaActivo: boolean;
  version: number;
}

/** Perfil, contraseña, segundo factor, avisos y delegación (HU-011, 052, 053, 059 y 064). */
@Component({
  selector: 'app-cuenta',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Delegaciones, PreferenciasAviso],
  template: `
    <h1 class="titulo">Mi cuenta</h1>
    <p class="mt-1 break-words text-slate-700">{{ sesion.sesion()?.usuario?.correo }}</p>

    @if (perfil(); as datos) {
      <section class="tarjeta mt-4" aria-labelledby="t-perfil">
        <h2 id="t-perfil" class="text-lg font-semibold">Mis datos</h2>
        <app-mensajes [envio]="envioPerfil" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardarPerfil()" novalidate>
          <app-campo
            etiqueta="Nombres"
            [obligatorio]="true"
            [error]="envioPerfil.errorDe('nombres')"
          >
            <input class="campo" name="nombres" maxlength="150" [(ngModel)]="nombres" />
          </app-campo>
          <app-campo
            etiqueta="Apellidos"
            [obligatorio]="true"
            [error]="envioPerfil.errorDe('apellidos')"
          >
            <input class="campo" name="apellidos" maxlength="150" [(ngModel)]="apellidos" />
          </app-campo>
          <div>
            <button type="submit" class="boton-primario" [disabled]="envioPerfil.ocupado()">
              Guardar datos
            </button>
          </div>
        </form>
      </section>
    }

    <section class="tarjeta mt-4" aria-labelledby="t-clave">
      <h2 id="t-clave" class="text-lg font-semibold">Cambiar contraseña</h2>
      <app-mensajes [envio]="envioClave" />
      <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="cambiar()" novalidate>
        <app-campo
          etiqueta="Contraseña actual"
          [obligatorio]="true"
          [error]="envioClave.errorDe('actual')"
        >
          <input
            class="campo"
            type="password"
            name="actual"
            autocomplete="current-password"
            maxlength="128"
            [(ngModel)]="actual"
          />
        </app-campo>
        <app-campo
          etiqueta="Contraseña nueva"
          [obligatorio]="true"
          ayuda="De 12 a 128 caracteres."
          [error]="envioClave.errorDe('nueva')"
        >
          <input
            class="campo"
            type="password"
            name="nueva"
            autocomplete="new-password"
            maxlength="128"
            [(ngModel)]="nueva"
          />
        </app-campo>
        <div>
          <button type="submit" class="boton-primario" [disabled]="envioClave.ocupado()">
            Cambiar contraseña
          </button>
        </div>
      </form>
    </section>

    @if (sesion.sesion()?.esPlataforma === false) {
      <app-preferencias-aviso />
      @if (acceso.tiene('solicitudes') && !acceso.acceso()?.auditorPuro) {
        <app-delegaciones />
      }
    }

    @if (perfil()?.mfaActivo === false) {
      <p class="tarjeta mt-4">
        Su cuenta no tiene segundo factor.
        <a routerLink="/mfa">Configurarlo</a>
      </p>
    }
  `,
})
export class Cuenta {
  private readonly api = inject(Api);
  protected readonly sesion = inject(SesionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly perfil = signal<Perfil | null>(null);
  protected readonly envioPerfil = new Envio();
  protected readonly envioClave = new Envio();
  protected nombres = '';
  protected apellidos = '';
  protected actual = '';
  protected nueva = '';

  constructor() {
    if (!this.sesion.sesion()?.esPlataforma) void this.envioPerfil.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    const perfil = await this.api.get<Perfil>('/perfil');
    this.nombres = perfil.nombres;
    this.apellidos = perfil.apellidos;
    this.perfil.set(perfil);
  }

  protected async guardarPerfil(): Promise<void> {
    await this.envioPerfil.ejecutar(async () => {
      await this.api.put('/perfil', {
        nombres: this.nombres,
        apellidos: this.apellidos,
        version: this.perfil()?.version,
      });
      await this.cargar();
      await this.sesion.consultar();
    }, 'Datos guardados.');
  }

  protected async cambiar(): Promise<void> {
    await this.envioClave.ejecutar(async () => {
      await this.api.post('/auth/contrasena', { actual: this.actual, nueva: this.nueva });
      this.actual = '';
      this.nueva = '';
    }, 'Contraseña cambiada.');
  }
}
