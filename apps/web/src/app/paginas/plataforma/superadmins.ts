import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { SesionService } from '../../sesion/sesion.service';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

interface Superadmin {
  id: string;
  correo: string;
  nombres: string;
  apellidos: string;
  estado: string;
  mfaActivo: boolean;
}

interface Accion {
  ruta: string;
  texto: string;
}

/** Administración de superadministradores (HU-086). */
@Component({
  selector: 'app-superadmins',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <h1 class="titulo">Superadministradores</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (persona of lista(); track persona.id) {
        <li class="py-3">
          <p class="break-words">
            <strong>{{ persona.nombres }} {{ persona.apellidos }}</strong> · {{ persona.correo }} ·
            {{ persona.estado }}
          </p>
          <div class="mt-2 flex flex-wrap gap-2">
            @for (accion of acciones(persona); track accion.ruta) {
              <button type="button" class="boton-secundario" (click)="aplicar(persona, accion)">
                {{ accion.texto }}
              </button>
            }
          </div>
        </li>
      }
    </ul>

    <section class="tarjeta mt-4" aria-labelledby="t-nuevo">
      <h2 id="t-nuevo" class="text-lg font-semibold">Invitar superadministrador</h2>
      <app-mensajes [envio]="alta" />
      <form class="mt-3 grid gap-4 sm:grid-cols-3" (ngSubmit)="invitar()" novalidate>
        <app-campo etiqueta="Nombres" [obligatorio]="true" [error]="alta.errorDe('nombres')">
          <input class="campo" name="nombres" maxlength="150" [(ngModel)]="nuevo.nombres" />
        </app-campo>
        <app-campo etiqueta="Apellidos" [obligatorio]="true" [error]="alta.errorDe('apellidos')">
          <input class="campo" name="apellidos" maxlength="150" [(ngModel)]="nuevo.apellidos" />
        </app-campo>
        <app-campo etiqueta="Correo" [obligatorio]="true" [error]="alta.errorDe('correo')">
          <input
            class="campo"
            type="email"
            name="correo"
            maxlength="254"
            [(ngModel)]="nuevo.correo"
          />
        </app-campo>
        <div>
          <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
            Enviar invitación
          </button>
        </div>
      </form>
    </section>
  `,
})
export class Superadmins {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);
  private readonly base = '/plataforma/superadministradores';

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Superadmin[]>([]);
  protected nuevo = { nombres: '', apellidos: '', correo: '' };

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.lista.set(await this.api.get<Superadmin[]>(this.base));
  }

  protected acciones(persona: Superadmin): Accion[] {
    if (persona.id === this.sesion.sesion()?.usuario.id) return [];
    if (persona.estado === 'Invitado') {
      return [{ ruta: 'reenviar-invitacion', texto: 'Reenviar invitación' }];
    }
    if (persona.estado !== 'Activo') return [{ ruta: 'activar', texto: 'Activar' }];
    return [
      { ruta: 'bloquear', texto: 'Bloquear' },
      { ruta: 'desactivar', texto: 'Desactivar' },
      { ruta: 'restablecer-contrasena', texto: 'Restablecer contraseña' },
      { ruta: 'restablecer-mfa', texto: 'Restablecer segundo factor' },
    ];
  }

  protected async aplicar(persona: Superadmin, accion: Accion): Promise<void> {
    let cuerpo = {};
    if (accion.ruta !== 'reenviar-invitacion') {
      const respuesta = await this.confirmacion.pedir({
        titulo: `${accion.texto}: ${persona.nombres} ${persona.apellidos}`,
        accion: accion.texto,
        motivo: { etiqueta: 'Motivo', obligatorio: true },
      });
      if (!respuesta) return;
      cuerpo = { motivo: respuesta.motivo };
    }
    await this.envio.ejecutar(async () => {
      await this.api.post(`${this.base}/${persona.id}/${accion.ruta}`, cuerpo);
      await this.cargar();
    }, 'Listo.');
  }

  protected async invitar(): Promise<void> {
    await this.alta.ejecutar(async () => {
      await this.api.post(this.base, this.nuevo);
      this.nuevo = { nombres: '', apellidos: '', correo: '' };
      await this.cargar();
    }, 'Invitación enviada.');
  }
}
