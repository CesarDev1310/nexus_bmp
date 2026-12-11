import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { enlaceDe } from '../../nucleo/ia';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

interface Anomalia {
  id: string;
  regla: string;
  modulo: string;
  titulo: string;
  criterio: string;
  valor: number;
  referencia: number;
  moneda: string | null;
  enlace: string;
  detectada: string;
  estado: 'pendiente' | 'confirmada' | 'descartada';
  nota: string | null;
  version: number;
  puedeRevisar: boolean;
}

const ESTADO: Record<Anomalia['estado'], string> = {
  pendiente: 'Por revisar',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
};

/** Hallazgos informativos con su criterio; una persona decide qué hacer con cada uno (HU-045). */
@Component({
  selector: 'app-anomalias',
  imports: [FormsModule, FechaPipe, Campo, Mensajes, Paginador, RouterLink],
  template: `
    <h1 class="titulo">Anomalías</h1>
    <p class="mt-1 text-sm text-slate-600">
      Son avisos informativos: nada se bloquea ni se corrige solo. Cada una explica el criterio con
      que se señaló y espera su revisión.
    </p>
    <app-mensajes [envio]="envio" />

    <div class="tarjeta mt-4 flex flex-wrap items-end gap-3">
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="estado" (ngModelChange)="cargar(1)">
          <option value="">Todas</option>
          <option value="pendiente">Por revisar</option>
          <option value="confirmada">Confirmadas</option>
          <option value="descartada">Descartadas</option>
        </select>
      </app-campo>
      <button
        type="button"
        class="boton-secundario"
        [disabled]="envio.ocupado()"
        (click)="analizar()"
      >
        Buscar anomalías ahora
      </button>
    </div>

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'anomalía' : 'anomalías' }}
      </p>
      @if (datos.total === 0) {
        <p class="tarjeta mt-2">
          No hay anomalías con ese criterio. El asistente debe estar habilitado para buscarlas.
        </p>
      }
      <ul class="mt-2 space-y-3">
        @for (a of datos.elementos; track a.id) {
          <li class="tarjeta" [attr.data-estado]="a.estado">
            <h2 class="text-base font-semibold break-words">{{ a.titulo }}</h2>
            <p class="mt-1 text-sm text-slate-600">
              {{ estadoDe(a.estado) }} · detectada el {{ a.detectada | fecha }}
            </p>
            <p class="mt-2 break-words"><strong>Criterio:</strong> {{ a.criterio }}</p>
            <p class="mt-1">
              <a [routerLink]="destino(a.enlace).ruta">Ver el registro</a>
            </p>
            @if (a.nota) {
              <p class="mt-1 text-sm break-words"><strong>Nota:</strong> {{ a.nota }}</p>
            }
            @if (a.puedeRevisar) {
              <div class="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <app-campo etiqueta="Nota (opcional)">
                  <input
                    class="campo"
                    maxlength="500"
                    [name]="'nota-' + a.id"
                    [(ngModel)]="notas[a.id]"
                  />
                </app-campo>
                <button
                  type="button"
                  class="boton-primario"
                  [disabled]="envio.ocupado()"
                  (click)="revisar(a, 'confirmada')"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  class="boton-secundario"
                  [disabled]="envio.ocupado()"
                  (click)="revisar(a, 'descartada')"
                >
                  Descartar
                </button>
              </div>
            }
          </li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Anomalias {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Anomalia> | null>(null);
  protected estado = '';
  protected notas: Record<string, string> = {};
  protected readonly estadoDe = (valor: Anomalia['estado']): string => ESTADO[valor];
  protected readonly destino = enlaceDe;

  constructor() {
    void this.cargar(1);
  }

  protected cargar(pagina: number): Promise<boolean> {
    return this.envio.ejecutar(async () => {
      const datos = await this.api.get<Pagina<Anomalia>>('/ia/anomalias', {
        pagina,
        estado: this.estado,
      });
      this.lista.set(datos);
    });
  }

  protected async analizar(): Promise<void> {
    let nuevas = 0;
    const hecho = await this.envio.ejecutar(async () => {
      nuevas = (await this.api.post<{ nuevas: number }>('/ia/anomalias/analisis')).nuevas;
    });
    if (hecho) {
      await this.cargar(1);
      this.envio.hecho.set(
        nuevas === 0 ? 'No hay anomalías nuevas.' : `Se encontraron ${nuevas} anomalías nuevas.`,
      );
    }
  }

  protected async revisar(a: Anomalia, estado: 'confirmada' | 'descartada'): Promise<void> {
    const nota = this.notas[a.id]?.trim();
    const hecho = await this.envio.ejecutar(
      () => this.api.put(`/ia/anomalias/${a.id}/revision`, { version: a.version, estado, nota }),
      estado === 'confirmada' ? 'Anomalía confirmada.' : 'Anomalía descartada.',
    );
    if (hecho) await this.cargarSinBorrarMensaje();
  }

  private async cargarSinBorrarMensaje(): Promise<void> {
    const datos = await this.api.get<Pagina<Anomalia>>('/ia/anomalias', {
      pagina: this.lista()?.pagina ?? 1,
      estado: this.estado,
    });
    this.lista.set(datos);
  }
}
