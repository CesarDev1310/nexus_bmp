import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Pagina } from '../../nucleo/api';
import type { EntradaAuditoria } from '../../nucleo/auditoria';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { EntradasAuditoria } from '../../ui/entradas-auditoria';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

/** Cronología de un usuario (HU-011). Se carga a pedido porque consultarla se audita. */
@Component({
  selector: 'app-actividad',
  imports: [FormsModule, Campo, Mensajes, Paginador, EntradasAuditoria],
  host: { class: 'block' },
  template: `
    <h2 id="t-actividad" class="text-lg font-semibold">Actividad</h2>
    <app-mensajes [envio]="envio" />
    <form class="mt-3 grid gap-3 sm:grid-cols-3" (ngSubmit)="cargar(1)">
      <app-campo etiqueta="Desde">
        <input class="campo" type="date" name="desde" [(ngModel)]="desde" />
      </app-campo>
      <app-campo etiqueta="Hasta">
        <input class="campo" type="date" name="hasta" [(ngModel)]="hasta" />
      </app-campo>
      <div class="self-end">
        <button type="submit" class="boton-secundario" [disabled]="envio.ocupado()">
          Ver actividad
        </button>
      </div>
    </form>
    @if (lista(); as datos) {
      @if (datos.total === 0) {
        <p class="mt-3">No hay actividad en ese periodo.</p>
      } @else {
        <app-entradas-auditoria class="mt-2" [entradas]="datos.elementos" />
        <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
      }
    }
  `,
})
export class Actividad {
  private readonly api = inject(Api);
  readonly usuarioId = input.required<string>();

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<EntradaAuditoria> | null>(null);
  protected desde = '';
  protected hasta = '';

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<EntradaAuditoria>>(`/usuarios/${this.usuarioId()}/actividad`, {
          pagina,
          desde: this.desde,
          hasta: this.hasta,
        }),
      ),
    );
  }
}
