import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

/** Política de retención de los datos de las empresas desactivadas (HU-080 CA3). */
@Component({
  selector: 'app-retencion',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <h1 class="titulo">Retención de datos</h1>
    <app-mensajes [envio]="envio" />

    <section class="tarjeta mt-4">
      <p>
        Cumplido el plazo desde que una empresa se desactivó, sus datos operativos se borran y los
        datos personales se anonimizan. Se conservan los identificadores y la auditoría.
      </p>
      <form class="mt-3 flex flex-wrap items-end gap-3" (ngSubmit)="guardar()" novalidate>
        <app-campo etiqueta="Años de retención" [error]="envio.errorDe('anios')">
          <input class="campo" type="number" name="anios" min="1" max="20" [(ngModel)]="anios" />
        </app-campo>
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">Guardar</button>
      </form>
      <h2 class="mt-4 text-lg font-semibold">Ejecutar ahora</h2>
      <p class="mt-1 text-sm text-slate-600">
        La depuración también corre sola. Cada ejecución queda registrada.
      </p>
      <button
        type="button"
        class="boton-peligro mt-2"
        [disabled]="envio.ocupado()"
        (click)="ejecutar()"
      >
        Depurar lo vencido
      </button>
    </section>
  `,
})
export class Retencion {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly envio = new Envio();
  protected anios: number | null = null;

  constructor() {
    void this.envio.ejecutar(async () => {
      this.anios = (await this.api.get<{ anios: number }>('/plataforma/retencion')).anios;
    });
  }

  protected async guardar(): Promise<void> {
    await this.envio.ejecutar(
      () => this.api.put('/plataforma/retencion', { anios: this.anios }),
      'Política guardada.',
    );
  }

  protected async ejecutar(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Depurar los datos vencidos',
      texto: 'Los datos de las empresas que cumplieron su retención se borran sin vuelta atrás.',
      accion: 'Depurar',
    });
    if (!confirmado) return;
    let empresas = 0;
    const hecho = await this.envio.ejecutar(async () => {
      ({ empresas } = await this.api.post<{ empresas: number }>('/plataforma/retencion/ejecutar'));
    });
    if (hecho) this.envio.hecho.set(`Empresas depuradas: ${empresas}.`);
  }
}
