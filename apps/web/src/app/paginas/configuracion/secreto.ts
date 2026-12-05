import { Component, input, output, signal } from '@angular/core';

/** Una clave o un secreto que solo se muestra ahora. */
@Component({
  selector: 'app-secreto',
  host: { class: 'block' },
  template: `
    <div class="my-3 rounded-md border border-amber-700 bg-amber-50 p-3">
      <p class="font-medium">{{ titulo() }}</p>
      <p class="text-sm">Cópiela ahora: no se volverá a mostrar.</p>
      <input
        class="campo mt-2 font-mono text-sm"
        readonly
        [attr.aria-label]="titulo()"
        [value]="valor()"
        (focus)="seleccionar($event)"
      />
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" class="boton-secundario" (click)="copiar()">Copiar</button>
        <button type="button" class="boton-secundario" (click)="cerrar.emit()">Ya la guardé</button>
        <span role="status" class="text-sm">{{ aviso() }}</span>
      </div>
    </div>
  `,
})
export class Secreto {
  readonly titulo = input.required<string>();
  readonly valor = input.required<string>();
  readonly cerrar = output<void>();
  protected readonly aviso = signal('');

  protected seleccionar(evento: Event): void {
    (evento.target as HTMLInputElement).select();
  }

  protected async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.valor());
      this.aviso.set('Copiada.');
    } catch {
      this.aviso.set('Selecciónela y cópiela a mano.');
    }
  }
}
