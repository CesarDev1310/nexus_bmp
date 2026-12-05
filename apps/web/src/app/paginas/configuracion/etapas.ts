import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Campo } from '../../ui/campo';
import type { Etapa } from '../solicitudes/modelos';
import type { Persona } from './empresa';

/** HU-060 CA1. */
const MAXIMO_ETAPAS = 5;

/** Etapas de una ruta de aprobación. Edita la lista que recibe. */
@Component({
  selector: 'app-etapas',
  imports: [FormsModule, Campo],
  template: `
    @for (etapa of etapas(); track $index; let i = $index) {
      <fieldset class="mt-3 rounded-md border border-slate-300 p-3">
        <legend class="px-1 font-medium">Etapa {{ i + 1 }}</legend>
        <div class="grid gap-3 sm:grid-cols-3">
          <app-campo etiqueta="Quién aprueba">
            <select
              class="campo"
              [name]="grupo() + '-quien-' + i"
              [ngModelOptions]="{ standalone: true }"
              [(ngModel)]="etapa.tipo"
            >
              <option value="jefe_area">Jefe del área del solicitante</option>
              <option value="jefe_superior">Jefe del área superior</option>
              <option value="usuario">Un usuario</option>
              <option value="rol">Un rol</option>
            </select>
          </app-campo>
          @if (etapa.tipo === 'usuario') {
            <app-campo etiqueta="Usuario">
              <select
                class="campo"
                [ngModelOptions]="{ standalone: true }"
                [(ngModel)]="etapa.usuarioId"
              >
                @for (persona of personas(); track persona.id) {
                  <option [ngValue]="persona.id">
                    {{ persona.nombres }} {{ persona.apellidos }}
                  </option>
                }
              </select>
            </app-campo>
          }
          @if (etapa.tipo === 'rol') {
            <app-campo etiqueta="Rol">
              <select
                class="campo"
                [ngModelOptions]="{ standalone: true }"
                [(ngModel)]="etapa.rolId"
              >
                @for (rol of roles(); track rol.id) {
                  <option [ngValue]="rol.id">{{ rol.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="Ámbito">
              <select
                class="campo"
                [ngModelOptions]="{ standalone: true }"
                [(ngModel)]="etapa.ambito"
              >
                <option value="area">Área del solicitante</option>
                <option value="empresa">Toda la empresa</option>
              </select>
            </app-campo>
          }
          <app-campo etiqueta="Plazo en horas" ayuda="De 1 a 720; vacío es sin plazo.">
            <input
              class="campo"
              type="number"
              min="1"
              max="720"
              [ngModelOptions]="{ standalone: true }"
              [(ngModel)]="etapa.plazoHoras"
            />
          </app-campo>
          <app-campo etiqueta="O en días hábiles" ayuda="De 1 a 30, según el calendario.">
            <input
              class="campo"
              type="number"
              min="1"
              max="30"
              [ngModelOptions]="{ standalone: true }"
              [(ngModel)]="etapa.plazoDias"
            />
          </app-campo>
        </div>
        <button
          type="button"
          class="boton-peligro mt-2"
          [attr.aria-label]="'Quitar etapa ' + (i + 1) + ' de ' + titulo()"
          (click)="etapas().splice(i, 1)"
        >
          Quitar etapa
        </button>
      </fieldset>
    }
    <button
      type="button"
      class="boton-secundario mt-3"
      [disabled]="etapas().length >= maximo"
      [attr.aria-label]="'Agregar etapa a ' + titulo()"
      (click)="etapas().push({ tipo: 'jefe_area' })"
    >
      Agregar etapa
    </button>
  `,
})
export class Etapas {
  readonly etapas = input.required<Etapa[]>();
  readonly personas = input.required<Persona[]>();
  readonly roles = input.required<{ id: string; nombre: string }[]>();
  /** Distingue los controles de cada ruta. */
  readonly grupo = input.required<string>();
  readonly titulo = input.required<string>();
  protected readonly maximo = MAXIMO_ETAPAS;
}

/** Solo lo que corresponde al tipo de aprobador. */
export const etapasPorEnviar = (etapas: Etapa[]) =>
  etapas.map((e) => ({
    tipo: e.tipo,
    ...(e.tipo === 'usuario' ? { usuarioId: e.usuarioId } : {}),
    ...(e.tipo === 'rol' ? { rolId: e.rolId, ambito: e.ambito } : {}),
    plazoHoras: e.plazoHoras || null,
    plazoDias: e.plazoDias || null,
  }));
