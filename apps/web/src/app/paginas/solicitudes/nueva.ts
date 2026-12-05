import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import type { TipoSolicitud } from './modelos';

/** Elige el tipo y abre un borrador (HU-018). */
@Component({
  selector: 'app-nueva-solicitud',
  imports: [Mensajes],
  template: `
    <h1 class="titulo">Nueva solicitud</h1>
    <app-mensajes [envio]="envio" />

    @if (tipos(); as lista) {
      <ul class="mt-4 grid gap-3 sm:grid-cols-2">
        @for (tipo of lista; track tipo.id) {
          <li class="tarjeta">
            <p class="font-semibold break-words">{{ tipo.nombre }}</p>
            @if (!tipo.conFlujo) {
              <p class="text-sm text-slate-600">Sin flujo de aprobación: aún no podrá enviarse.</p>
            }
            <button
              type="button"
              class="boton-primario mt-2"
              [disabled]="envio.ocupado()"
              [attr.aria-label]="'Crear solicitud de ' + tipo.nombre"
              (click)="crear(tipo)"
            >
              Crear
            </button>
          </li>
        } @empty {
          <li class="tarjeta">
            Todavía no hay tipos de solicitud. Pida a su administrador que los configure.
          </li>
        }
      </ul>
    }
  `,
})
export class NuevaSolicitud {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected readonly envio = new Envio();
  protected readonly tipos = signal<TipoSolicitud[] | null>(null);
  /** Una clave por tipo: un doble clic o un reintento no crea dos borradores. */
  private readonly claves = new Map<string, string>();

  constructor() {
    void this.envio.ejecutar(async () => {
      const todos = await this.api.todos<TipoSolicitud>('/tipos-solicitud');
      this.tipos.set(todos.filter((t) => t.activo));
    });
  }

  protected async crear(tipo: TipoSolicitud): Promise<void> {
    const clave = this.claves.get(tipo.id) ?? crypto.randomUUID();
    this.claves.set(tipo.id, clave);
    await this.envio.ejecutar(async () => {
      const { id } = await this.api.post<{ id: string }>(
        '/solicitudes',
        { tipoId: tipo.id },
        clave,
      );
      await this.router.navigate(['/solicitudes', id]);
    });
  }
}
