import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import type { TipoSolicitud } from '../solicitudes/modelos';

@Component({
  selector: 'app-tipos',
  imports: [RouterLink, Mensajes, Paginador],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Tipos de solicitud</h1>
    <app-mensajes [envio]="envio" />
    @if (acceso.puede('configuracion', 'crear')) {
      <p class="mt-3"><a routerLink="nuevo" class="boton-primario">Nuevo tipo</a></p>
    }

    @if (lista(); as datos) {
      <ul class="tarjeta mt-4 divide-y divide-slate-200">
        @for (tipo of datos.elementos; track tipo.id) {
          <li class="py-2 break-words">
            <a [routerLink]="tipo.id">{{ tipo.nombre }}</a>
            · {{ tipo.activo ? 'Activo' : 'Inactivo' }} ·
            {{ tipo.conFlujo ? 'Con flujo' : 'Sin flujo: todavía no se puede enviar' }}
          </li>
        } @empty {
          <li class="py-2">Todavía no hay tipos de solicitud.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Tipos {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);
  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<TipoSolicitud> | null>(null);

  constructor() {
    void this.cargar(1);
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(await this.api.get<Pagina<TipoSolicitud>>('/tipos-solicitud', { pagina })),
    );
  }
}
