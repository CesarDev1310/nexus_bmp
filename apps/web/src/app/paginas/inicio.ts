import { Component, inject, signal } from '@angular/core';
import { SesionService } from '../sesion/sesion.service';

/** Pantalla inicial de R0. El menú por módulos y permisos llega con HU-002. */
@Component({
  selector: 'app-inicio',
  template: `
    @if (servicio.sesion(); as sesion) {
      <header class="border-b border-slate-300 bg-white">
        <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 p-4">
          <div class="min-w-0">
            <p class="font-semibold">NEXUS</p>
            <p class="text-sm break-words text-slate-600">{{ sesion.empresa.nombreComercial }}</p>
          </div>
          <button type="button" class="boton-secundario" (click)="cerrar()">Cerrar sesión</button>
        </div>
      </header>
      <main class="mx-auto max-w-5xl p-4">
        <h1 class="text-2xl font-semibold break-words">
          Hola, {{ sesion.usuario.nombres }} {{ sesion.usuario.apellidos }}
        </h1>
        <p class="mt-2 break-words text-slate-700">{{ sesion.usuario.correo }}</p>
        <p class="mt-6 rounded-md border border-slate-300 bg-white p-4">
          Todavía no hay módulos disponibles.
        </p>
        @if (error()) {
          <p role="alert" class="mt-4 text-red-700">{{ error() }}</p>
        }
      </main>
    }
  `,
})
export class Inicio {
  protected readonly servicio = inject(SesionService);
  protected readonly error = signal<string | null>(null);

  protected async cerrar(): Promise<void> {
    this.error.set(null);
    try {
      await this.servicio.cerrar();
    } catch {
      this.error.set('No se pudo cerrar la sesión. Intente nuevamente.');
    }
  }
}
