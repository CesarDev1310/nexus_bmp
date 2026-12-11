import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import type { EstadoAsistente } from '../../nucleo/ia';
import { Mensajes } from '../../ui/mensajes';

/** Quien administra decide si los datos de la empresa pueden llegar al asistente (HU-044). */
@Component({
  selector: 'app-configuracion-asistente',
  imports: [RouterLink, Mensajes],
  template: `
    <h1 class="titulo">Asistente de IA</h1>
    <app-mensajes [envio]="envio" />

    @if (estado(); as actual) {
      <section class="tarjeta mt-4" aria-labelledby="t-estado">
        <h2 id="t-estado" class="text-lg font-semibold">
          Estado:
          <span data-testid="estado">{{ actual.habilitado ? 'habilitado' : 'deshabilitado' }}</span>
        </h2>
        <p class="mt-2">
          Al habilitarlo, las personas de su empresa pueden hacer preguntas sobre los registros que
          ya tienen permiso de ver. Para responder, el asistente envía esos registros, y solo esos,
          al proveedor de IA <strong>{{ actual.proveedor }}</strong> (modelo {{ actual.modelo }}).
        </p>
        <ul class="mt-2 list-disc pl-5 text-sm text-slate-700">
          <li>El proveedor no entrena modelos con los datos de la empresa (por contrato).</li>
          <li>Cada consulta queda registrada, con sus fuentes, para quien audita la empresa.</li>
          <li>También se activa la búsqueda diaria de anomalías y los resúmenes.</li>
          <li>Cada persona puede hacer hasta {{ actual.consultasPorHora }} consultas por hora.</li>
        </ul>
        @if (actual.demostracion) {
          <p class="mt-2 text-sm text-amber-900" role="note">
            Modo de demostración: no hay un modelo conectado y no sale ningún dato de NEXUS.
          </p>
        }
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            class="boton-primario"
            [disabled]="envio.ocupado()"
            (click)="cambiar(!actual.habilitado)"
          >
            {{ actual.habilitado ? 'Deshabilitar el asistente' : 'Habilitar el asistente' }}
          </button>
          <a routerLink="/auditoria/ia" class="boton-secundario">Ver el registro de consultas</a>
        </div>
      </section>
    }
  `,
})
export class ConfiguracionAsistente {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly estado = signal<EstadoAsistente | null>(null);

  constructor() {
    void this.envio.ejecutar(async () => {
      this.estado.set(await this.api.get<EstadoAsistente>('/ia/estado'));
    });
  }

  protected async cambiar(habilitado: boolean): Promise<void> {
    const hecho = await this.envio.ejecutar(
      () => this.api.put('/ia/configuracion', { habilitado }),
      habilitado ? 'El asistente quedó habilitado.' : 'El asistente quedó deshabilitado.',
    );
    if (hecho) this.estado.set(await this.api.get<EstadoAsistente>('/ia/estado'));
  }
}
