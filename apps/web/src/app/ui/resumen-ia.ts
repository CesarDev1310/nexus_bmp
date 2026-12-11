import { Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { enlaceDe, type EstadoAsistente, type RespuestaAsistente } from '../nucleo/ia';
import { Mensajes } from './mensajes';

/**
 * Resumen de un registro con el asistente (HU-045 CA1). Solo aparece si la empresa lo habilitó, y
 * enlaza la fuente de la que sale cada dato.
 */
@Component({
  selector: 'app-resumen-ia',
  imports: [RouterLink, Mensajes],
  template: `
    @if (disponible()) {
      <section class="mt-3" aria-labelledby="t-resumen-ia">
        <h2 id="t-resumen-ia" class="sr-only">Resumen con IA</h2>
        <button
          type="button"
          class="boton-secundario"
          [disabled]="envio.ocupado()"
          (click)="resumir()"
        >
          {{ envio.ocupado() ? 'Resumiendo…' : 'Resumir con IA' }}
        </button>
        <app-mensajes [envio]="envio" />
        <div aria-live="polite">
          @if (resumen(); as actual) {
            <div class="tarjeta mt-2" data-testid="resumen-ia">
              <p class="break-words whitespace-pre-wrap">{{ actual.respuesta }}</p>
              @if (actual.fuentes.length > 0) {
                <p class="mt-2 text-sm text-slate-600">
                  Fuente:
                  @for (fuente of actual.fuentes; track fuente.n) {
                    <a
                      [routerLink]="destino(fuente.enlace).ruta"
                      [queryParams]="destino(fuente.enlace).params"
                      >{{ fuente.titulo }}</a
                    >
                  }
                </p>
              }
              <p class="mt-1 text-sm text-slate-600">
                Resumen automático: revíselo contra el registro antes de decidir.
              </p>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class ResumenIA {
  private readonly api = inject(Api);

  readonly tipo = input.required<string>();
  readonly objetoId = input.required<string>();

  protected readonly envio = new Envio();
  protected readonly disponible = signal(false);
  protected readonly resumen = signal<RespuestaAsistente | null>(null);
  protected readonly destino = enlaceDe;

  constructor() {
    this.api
      .get<EstadoAsistente>('/ia/estado')
      .then((estado) => this.disponible.set(estado.habilitado && estado.disponible))
      .catch(() => this.disponible.set(false));
  }

  protected async resumir(): Promise<void> {
    await this.envio.ejecutar(async () => {
      this.resumen.set(
        await this.api.post<RespuestaAsistente>('/ia/resumenes', {
          tipo: this.tipo(),
          id: this.objetoId(),
        }),
      );
    });
  }
}
