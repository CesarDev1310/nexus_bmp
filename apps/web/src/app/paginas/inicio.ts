import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../nucleo/acceso.service';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { SesionService } from '../sesion/sesion.service';
import { Mensajes } from '../ui/mensajes';

interface Resumen {
  pendientes: number;
  observadas: number;
  aprobadas: number;
  rechazadas: number;
  vencidas: number;
  total: number;
  porAprobar: number;
}

interface Tarjeta {
  titulo: string;
  valor: number;
  filtro: Record<string, string>;
  nota?: string;
}

/** Resumen de solicitudes según lo que cada persona puede ver (HU-014). */
@Component({
  selector: 'app-inicio',
  imports: [RouterLink, Mensajes],
  template: `
    @if (sesion.sesion(); as actual) {
      <h1 class="titulo">Hola, {{ actual.usuario.nombres }} {{ actual.usuario.apellidos }}</h1>
      <p class="mt-1 break-words text-slate-700">{{ actual.usuario.correo }}</p>
    }
    <app-mensajes [envio]="envio" />

    @if (!acceso.tiene('solicitudes')) {
      <p class="tarjeta mt-6">Todavía no hay módulos disponibles.</p>
    } @else if (resumen(); as cifras) {
      <h2 class="mt-6 text-lg font-semibold">Solicitudes</h2>
      <ul class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        @for (tarjeta of tarjetas(cifras); track tarjeta.titulo) {
          <li>
            <a
              class="tarjeta block h-full hover:bg-slate-100"
              routerLink="/solicitudes"
              [queryParams]="tarjeta.filtro"
            >
              <span class="block text-sm text-slate-700">{{ tarjeta.titulo }}</span>
              <span class="block text-3xl font-semibold tabular-nums">{{ tarjeta.valor }}</span>
              @if (tarjeta.nota) {
                <span class="block text-sm text-slate-600">{{ tarjeta.nota }}</span>
              }
            </a>
          </li>
        }
      </ul>
      @if (cifras.total === 0 && cifras.porAprobar === 0) {
        <p class="mt-3">Todavía no hay solicitudes enviadas.</p>
      }
    }
  `,
})
export class Inicio {
  private readonly api = inject(Api);
  protected readonly sesion = inject(SesionService);
  protected readonly acceso = inject(AccesoService);
  protected readonly envio = new Envio();
  protected readonly resumen = signal<Resumen | null>(null);

  constructor() {
    if (!this.acceso.tiene('solicitudes')) return;
    void this.envio.ejecutar(async () =>
      this.resumen.set(await this.api.get<Resumen>('/solicitudes/resumen')),
    );
  }

  protected tarjetas(cifras: Resumen): Tarjeta[] {
    const lista: Tarjeta[] = [
      { titulo: 'Pendientes', valor: cifras.pendientes, filtro: { estado: 'En revisión' } },
      {
        titulo: 'Vencidas',
        valor: cifras.vencidas,
        filtro: { vencida: 'true' },
        nota: 'Incluidas en Pendientes',
      },
      { titulo: 'Observadas', valor: cifras.observadas, filtro: { estado: 'Observada' } },
      { titulo: 'Aprobadas', valor: cifras.aprobadas, filtro: { estado: 'Aprobada' } },
      { titulo: 'Rechazadas', valor: cifras.rechazadas, filtro: { estado: 'Rechazada' } },
    ];
    if (cifras.porAprobar > 0) {
      lista.unshift({
        titulo: 'Por aprobar',
        valor: cifras.porAprobar,
        filtro: { bandeja: 'por_aprobar' },
      });
    }
    return lista;
  }
}
