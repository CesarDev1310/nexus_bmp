import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, type Pagina } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { FechaPipe } from '../nucleo/formato';
import { NotificacionesService, SONDEO_MS } from '../nucleo/notificaciones.service';
import { Mensajes } from '../ui/mensajes';
import { Paginador } from '../ui/paginador';

interface Notificacion {
  id: string;
  titulo: string;
  solicitudId: string | null;
  creada: string;
  leidaEn: string | null;
}

/** Centro de notificaciones (HU-040). */
@Component({
  selector: 'app-notificaciones',
  imports: [FechaPipe, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Notificaciones</h1>
    <app-mensajes [envio]="envio" />
    <button type="button" class="boton-secundario mt-3" (click)="marcarTodas()">
      Marcar todas como leídas
    </button>

    @if (lista(); as datos) {
      <ul class="tarjeta mt-3 divide-y divide-slate-200">
        @for (aviso of datos.elementos; track aviso.id) {
          <li class="flex flex-wrap items-center justify-between gap-2 py-2">
            <div class="min-w-0 break-words">
              <p [class.font-semibold]="!aviso.leidaEn">
                @if (!aviso.leidaEn) {
                  <span class="sr-only">Sin leer: </span>
                }
                {{ aviso.titulo }}
              </p>
              <p class="text-sm text-slate-600">{{ aviso.creada | fecha }}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              @if (aviso.solicitudId) {
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-label]="'Abrir: ' + aviso.titulo"
                  (click)="abrir(aviso)"
                >
                  Abrir
                </button>
              }
              @if (!aviso.leidaEn) {
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-label]="'Marcar leída: ' + aviso.titulo"
                  (click)="marcar(aviso)"
                >
                  Marcar leída
                </button>
              }
            </div>
          </li>
        } @empty {
          <li class="py-2">No tiene notificaciones.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Notificaciones {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly avisos = inject(NotificacionesService);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Notificacion> | null>(null);

  constructor() {
    void this.cargar(1);
    // Lo nuevo aparece sin recargar la página (CA4).
    const intervalo = setInterval(() => void this.cargar(this.lista()?.pagina ?? 1), SONDEO_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () => {
      this.lista.set(await this.api.get<Pagina<Notificacion>>('/notificaciones', { pagina }));
      await this.avisos.refrescar();
    });
  }

  protected async marcar(aviso: Notificacion): Promise<void> {
    await this.api.post(`/notificaciones/${aviso.id}/leida`);
    await this.cargar(this.lista()?.pagina ?? 1);
  }

  protected async marcarTodas(): Promise<void> {
    await this.envio.ejecutar(() => this.api.post('/notificaciones/leidas'));
    await this.cargar(1);
  }

  /** La pantalla de destino revalida el permiso y, sin acceso, lo dice sin revelar datos. */
  protected async abrir(aviso: Notificacion): Promise<void> {
    if (!aviso.leidaEn) await this.marcar(aviso);
    await this.router.navigate(['/solicitudes', aviso.solicitudId]);
  }
}
