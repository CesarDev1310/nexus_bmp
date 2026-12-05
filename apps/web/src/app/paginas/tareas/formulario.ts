import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { type EdicionTarea, type OpcionesTarea, PRIORIDADES } from './modelos';

/** Los datos de una tarea (HU-036 CA1). */
@Component({
  selector: 'app-campos-tarea',
  imports: [FormsModule, Campo],
  host: { class: 'grid gap-4 sm:grid-cols-2' },
  template: `
    <app-campo
      class="sm:col-span-2"
      etiqueta="Título"
      [obligatorio]="true"
      [error]="envio().errorDe('titulo')"
    >
      <input class="campo" maxlength="150" [(ngModel)]="datos().titulo" />
    </app-campo>
    <app-campo
      class="sm:col-span-2"
      etiqueta="Descripción"
      [error]="envio().errorDe('descripcion')"
    >
      <textarea
        class="campo"
        rows="3"
        maxlength="2000"
        [(ngModel)]="datos().descripcion"
      ></textarea>
    </app-campo>
    <app-campo etiqueta="Prioridad" [obligatorio]="true" [error]="envio().errorDe('prioridad')">
      <select class="campo" [(ngModel)]="datos().prioridad">
        @for (prioridad of prioridades; track prioridad) {
          <option [value]="prioridad">{{ prioridad }}</option>
        }
      </select>
    </app-campo>
    <app-campo
      etiqueta="Fecha límite"
      [obligatorio]="true"
      [error]="envio().errorDe('fechaLimite')"
    >
      <input class="campo" type="date" [(ngModel)]="datos().fechaLimite" />
    </app-campo>
    <app-campo
      class="sm:col-span-2"
      etiqueta="Responsable"
      [obligatorio]="true"
      ayuda="Una persona, o un área para que la tome alguno de sus integrantes."
      [error]="envio().errorDe('responsableId') ?? envio().errorDe('areaId')"
    >
      <select class="campo" [(ngModel)]="datos().asignada">
        <option value="">Seleccione</option>
        <optgroup label="Personas">
          @for (persona of opciones()?.responsables; track persona.id) {
            <option [value]="'persona:' + persona.id">{{ persona.nombre }}</option>
          }
        </optgroup>
        <optgroup label="Áreas">
          @for (area of opciones()?.areas; track area.id) {
            <option [value]="'area:' + area.id">{{ area.nombre }}</option>
          }
        </optgroup>
      </select>
    </app-campo>
  `,
})
export class CamposTarea {
  /** Se modifica en el sitio. */
  readonly datos = input.required<EdicionTarea>();
  readonly opciones = input.required<OpcionesTarea | null>();
  readonly envio = input.required<Envio>();

  protected readonly prioridades = PRIORIDADES;
}
