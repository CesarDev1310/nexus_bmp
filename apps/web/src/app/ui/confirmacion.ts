import {
  Component,
  effect,
  ElementRef,
  inject,
  Injectable,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface Pregunta {
  titulo: string;
  texto?: string;
  accion: string;
  /** Pide además un texto, por ejemplo el motivo de la acción. */
  motivo?: { etiqueta: string; obligatorio?: boolean; minimo?: number };
}

/** `null` si la persona se arrepintió. */
export type Respuesta = { motivo: string } | null;

/** Sección 2.2: enviar, decidir, cancelar, desactivar, revocar y eliminar se confirman. */
@Injectable({ providedIn: 'root' })
export class ConfirmacionService {
  readonly pendiente = signal<{ pregunta: Pregunta; resolver: (r: Respuesta) => void } | null>(
    null,
  );

  pedir(pregunta: Pregunta): Promise<Respuesta> {
    this.responder(null);
    return new Promise((resolver) => this.pendiente.set({ pregunta, resolver }));
  }

  responder(respuesta: Respuesta): void {
    const actual = this.pendiente();
    if (!actual) return;
    this.pendiente.set(null);
    actual.resolver(respuesta);
  }
}

@Component({
  selector: 'app-confirmacion',
  imports: [FormsModule],
  template: `
    <dialog
      #dialogo
      aria-labelledby="confirmacion-titulo"
      class="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg p-6 shadow-xl backdrop:bg-slate-900/60"
      (cancel)="$event.preventDefault(); servicio.responder(null)"
    >
      @if (servicio.pendiente(); as actual) {
        <form (ngSubmit)="aceptar()" novalidate>
          <h2 id="confirmacion-titulo" class="text-lg font-semibold">
            {{ actual.pregunta.titulo }}
          </h2>
          @if (actual.pregunta.texto) {
            <p class="mt-2 break-words">{{ actual.pregunta.texto }}</p>
          }
          @if (actual.pregunta.motivo; as pedido) {
            <label for="confirmacion-motivo" class="mt-4 mb-1 block font-medium">
              {{ pedido.etiqueta }}
              @if (pedido.obligatorio) {
                <span aria-hidden="true">*</span>
              }
            </label>
            <textarea
              id="confirmacion-motivo"
              name="motivo"
              class="campo"
              rows="3"
              maxlength="2000"
              [(ngModel)]="motivo"
              [attr.aria-invalid]="!!error()"
              [attr.aria-describedby]="error() ? 'confirmacion-error' : null"
            ></textarea>
            @if (error()) {
              <p id="confirmacion-error" role="alert" class="mt-1 text-sm text-red-700">
                {{ error() }}
              </p>
            }
          }
          <div class="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" class="boton-secundario" (click)="servicio.responder(null)">
              Volver
            </button>
            <button type="submit" class="boton-primario">{{ actual.pregunta.accion }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class Confirmacion {
  protected readonly servicio = inject(ConfirmacionService);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  protected motivo = '';
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const abierto = this.servicio.pendiente() !== null;
      const elemento = this.dialogo().nativeElement;
      if (abierto && !elemento.open) {
        this.motivo = '';
        this.error.set(null);
        elemento.showModal();
      } else if (!abierto && elemento.open) {
        elemento.close();
      }
    });
  }

  protected aceptar(): void {
    const pedido = this.servicio.pendiente()?.pregunta.motivo;
    const motivo = this.motivo.trim();
    if (pedido?.obligatorio && !motivo) {
      this.error.set('Complete este campo.');
    } else if (pedido?.minimo && motivo && motivo.length < pedido.minimo) {
      this.error.set(`Escriba al menos ${pedido.minimo} caracteres.`);
    } else {
      this.servicio.responder({ motivo });
    }
  }
}
