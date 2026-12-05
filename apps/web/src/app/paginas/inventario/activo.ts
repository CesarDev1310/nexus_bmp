import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { dia } from '../gastos/modelos';
import type { Activo, Persona } from './modelos';

type Detalle = Activo & {
  puedeEditar: boolean;
  historial: {
    accion: string;
    estado: string;
    responsable: Persona | null;
    comentario: string;
    usuario: Persona;
    fecha: string;
  }[];
  mantenimientos: {
    id: string;
    tipo: string;
    fecha: string;
    detalle: string;
    costo: string;
    registradoPor: Persona;
  }[];
};

const ACCIONES: Record<string, string> = {
  alta: 'Registro',
  asignar: 'Asignación',
  devolver: 'Devolución',
  mantenimiento: 'Envío a mantenimiento',
  finalizar: 'Fin del mantenimiento',
  baja: 'Baja',
};

const mantenimientoNuevo = () => ({ tipo: 'preventivo', fecha: '', detalle: '', costo: '' });

/** Un activo: asignación, estados y mantenimientos (HU-030). */
@Component({
  selector: 'app-activo',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes],
  template: `
    <p><a routerLink="/activos">Volver a activos</a></p>
    <app-mensajes [envio]="envio" />

    @if (activo(); as actual) {
      <h1 class="titulo mt-2">{{ actual.codigo }} · {{ actual.descripcion }}</h1>
      <section class="tarjeta mt-3">
        <dl class="grid gap-3 break-words sm:grid-cols-2">
          <div>
            <dt class="text-sm text-slate-600">Estado</dt>
            <dd>
              <strong data-testid="estado">{{ actual.estado }}</strong>
            </dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Responsable</dt>
            <dd>{{ actual.responsable?.nombre ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Serie</dt>
            <dd>{{ actual.serie || '—' }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Ubicación</dt>
            <dd>{{ actual.ubicacion || '—' }}</dd>
          </div>
        </dl>
      </section>

      @if (actual.acciones.length > 0) {
        <div class="mt-3 flex flex-wrap items-end gap-3">
          @if (actual.acciones.includes('asignar')) {
            <app-campo etiqueta="Asignar a" [error]="envio.errorDe('responsableId')">
              <select class="campo" name="responsableId" [(ngModel)]="responsableId">
                <option value="">Elija</option>
                @for (persona of personas(); track persona.id) {
                  <option [value]="persona.id">{{ persona.nombre }}</option>
                }
              </select>
            </app-campo>
            <button
              type="button"
              class="boton-primario"
              [disabled]="envio.ocupado() || !responsableId"
              (click)="cambiar(actual, 'asignar')"
            >
              Asignar
            </button>
          }
          @if (actual.acciones.includes('devolver')) {
            <button type="button" class="boton-primario" (click)="cambiar(actual, 'devolver')">
              Registrar devolución
            </button>
          }
          @if (actual.acciones.includes('mantenimiento')) {
            <button
              type="button"
              class="boton-secundario"
              (click)="cambiar(actual, 'mantenimiento')"
            >
              Enviar a mantenimiento
            </button>
          }
          @if (actual.acciones.includes('finalizar')) {
            <button type="button" class="boton-primario" (click)="cambiar(actual, 'finalizar')">
              Terminar mantenimiento
            </button>
          }
          @if (actual.acciones.includes('baja')) {
            <button type="button" class="boton-peligro" (click)="baja(actual)">Dar de baja</button>
          }
        </div>
      }

      <section class="tarjeta mt-4" aria-labelledby="t-mantenimientos">
        <h2 id="t-mantenimientos" class="text-lg font-semibold">Mantenimientos</h2>
        <ul class="divide-y divide-slate-200">
          @for (item of actual.mantenimientos; track item.id) {
            <li class="py-2 break-words">
              <p>
                <strong>{{ item.tipo === 'preventivo' ? 'Preventivo' : 'Correctivo' }}</strong>
                · {{ diaDe(item.fecha) }} · Costo {{ item.costo }}
                {{ acceso.empresa()?.moneda }}
              </p>
              <p class="whitespace-pre-wrap">{{ item.detalle }}</p>
              <p class="text-sm text-slate-600">Registrado por {{ item.registradoPor.nombre }}</p>
            </li>
          } @empty {
            <li class="py-2">Sin mantenimientos.</li>
          }
        </ul>
        @if (acceso.puede('inventario', 'crear')) {
          <h3 class="mt-3 font-semibold">Registrar mantenimiento</h3>
          <app-mensajes [envio]="mantenimientoEnvio" />
          <form class="mt-2 grid gap-3 sm:grid-cols-3" (ngSubmit)="registrar()" novalidate>
            <app-campo etiqueta="Tipo de mantenimiento">
              <select class="campo" name="tipo" [(ngModel)]="mantenimiento.tipo">
                <option value="preventivo">Preventivo</option>
                <option value="correctivo">Correctivo</option>
              </select>
            </app-campo>
            <app-campo
              etiqueta="Fecha"
              [obligatorio]="true"
              [error]="mantenimientoEnvio.errorDe('fecha')"
            >
              <input class="campo" type="date" name="fecha" [(ngModel)]="mantenimiento.fecha" />
            </app-campo>
            <app-campo
              etiqueta="Costo"
              [obligatorio]="true"
              [error]="mantenimientoEnvio.errorDe('costo')"
            >
              <input
                class="campo"
                name="costo"
                inputmode="decimal"
                [(ngModel)]="mantenimiento.costo"
              />
            </app-campo>
            <app-campo
              class="sm:col-span-3"
              etiqueta="Detalle"
              [obligatorio]="true"
              [error]="mantenimientoEnvio.errorDe('detalle')"
            >
              <textarea
                class="campo"
                rows="3"
                maxlength="2000"
                name="detalle"
                [(ngModel)]="mantenimiento.detalle"
              ></textarea>
            </app-campo>
            <div>
              <button
                type="submit"
                class="boton-secundario"
                [disabled]="mantenimientoEnvio.ocupado()"
              >
                Registrar
              </button>
            </div>
          </form>
        }
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-historial">
        <h2 id="t-historial" class="text-lg font-semibold">Historial</h2>
        <ul class="divide-y divide-slate-200">
          @for (item of actual.historial; track $index) {
            <li class="py-2 break-words">
              <p class="text-sm text-slate-600">
                {{ item.fecha | fecha }} · {{ item.usuario.nombre }}
              </p>
              <p>
                {{ nombreAccion(item.accion) }} · {{ item.estado }}
                @if (item.responsable) {
                  · {{ item.responsable.nombre }}
                }
              </p>
              @if (item.comentario) {
                <p class="whitespace-pre-wrap">{{ item.comentario }}</p>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class DetalleDeActivo {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly mantenimientoEnvio = new Envio();
  protected readonly activo = signal<Detalle | null>(null);
  protected readonly personas = signal<Persona[]>([]);
  protected readonly diaDe = dia;
  protected responsableId = '';
  protected mantenimiento = mantenimientoNuevo();
  private id = '';

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parametros) => {
        this.id = parametros.get('id') ?? '';
        this.activo.set(null);
        void this.envio.ejecutar(async () => {
          await this.cargar();
          if (this.activo()?.puedeEditar) {
            this.personas.set(await this.api.get<Persona[]>('/activos/responsables'));
          }
        });
      });
  }

  private async cargar(): Promise<void> {
    this.activo.set(await this.api.get<Detalle>(`/activos/${this.id}`));
  }

  protected nombreAccion(accion: string): string {
    return ACCIONES[accion] ?? accion;
  }

  protected async cambiar(actual: Detalle, accion: string, comentario = ''): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(`/activos/${this.id}/${accion}`, {
        version: actual.version,
        responsableId: accion === 'asignar' ? this.responsableId : null,
        comentario,
      });
      this.responsableId = '';
      await this.cargar();
    }, 'Listo.');
  }

  protected async baja(actual: Detalle): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Dar de baja el activo',
      texto: 'No podrá volver a asignarse.',
      accion: 'Dar de baja',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (respuesta) await this.cambiar(actual, 'baja', respuesta.motivo);
  }

  protected async registrar(): Promise<void> {
    await this.mantenimientoEnvio.ejecutar(async () => {
      await this.api.post(`/activos/${this.id}/mantenimientos`, this.mantenimiento);
      this.mantenimiento = mantenimientoNuevo();
      await this.cargar();
    }, 'Mantenimiento registrado.');
  }
}
