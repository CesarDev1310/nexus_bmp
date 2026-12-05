import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import type { Documento } from './modelos';

/** Fecha de vencimiento, anticipación y responsables de un documento (HU-035). */
@Component({
  selector: 'app-vencimiento-documento',
  imports: [FormsModule, Campo, Mensajes],
  host: { class: 'block' },
  template: `
    <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
      <app-mensajes class="sm:col-span-2" [envio]="envio" />
      <app-campo
        etiqueta="Fecha de vencimiento"
        ayuda="Déjela vacía si no vence."
        [error]="envio.errorDe('venceEl')"
      >
        <input class="campo" type="date" name="venceEl" [(ngModel)]="venceEl" />
      </app-campo>
      <app-campo
        etiqueta="Avisar con anticipación (días)"
        [error]="envio.errorDe('anticipacionDias')"
      >
        <input
          class="campo"
          type="number"
          min="0"
          max="365"
          name="anticipacion"
          [(ngModel)]="anticipacionDias"
        />
      </app-campo>
      <fieldset class="sm:col-span-2">
        <legend class="font-medium">Responsables</legend>
        <ul class="mt-1 max-h-48 overflow-y-auto rounded-md border border-slate-300 bg-white">
          @for (persona of personas(); track persona.id) {
            <li class="px-3">
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  class="size-5 shrink-0"
                  [checked]="responsables.has(persona.id)"
                  (change)="alternar(persona.id, $event)"
                />
                <span class="min-w-0 break-words">{{ persona.nombre }}</span>
              </label>
            </li>
          }
        </ul>
        @if (envio.errorDe('responsables'); as mensaje) {
          <p class="mt-1 text-sm text-red-700">{{ mensaje }}</p>
        }
      </fieldset>
      <div>
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
          Guardar vencimiento
        </button>
      </div>
    </form>
  `,
})
export class VencimientoDocumento {
  private readonly api = inject(Api);

  readonly documento = input.required<Documento>();
  readonly guardado = output<void>();

  protected readonly envio = new Envio();
  protected readonly personas = signal<{ id: string; nombre: string }[]>([]);
  protected venceEl = '';
  protected anticipacionDias = 30;
  protected readonly responsables = new Set<string>();

  constructor() {
    effect(() => {
      const documento = this.documento();
      untracked(() => {
        this.venceEl = documento.venceEl ?? '';
        this.anticipacionDias = documento.anticipacionDias;
        this.responsables.clear();
        for (const id of documento.responsables) this.responsables.add(id);
      });
    });
    void this.envio.ejecutar(async () =>
      this.personas.set(
        await this.api.get<{ id: string; nombre: string }[]>('/documentos/responsables'),
      ),
    );
  }

  protected alternar(id: string, evento: Event): void {
    if ((evento.target as HTMLInputElement).checked) this.responsables.add(id);
    else this.responsables.delete(id);
  }

  protected async guardar(): Promise<void> {
    const { id, version } = this.documento();
    const hecho = await this.envio.ejecutar(() =>
      this.api.put(`/documentos/${id}/vencimiento`, {
        version,
        venceEl: this.venceEl || null,
        anticipacionDias: Number(this.anticipacionDias),
        responsables: [...this.responsables],
      }),
    );
    if (hecho) this.guardado.emit();
  }
}
