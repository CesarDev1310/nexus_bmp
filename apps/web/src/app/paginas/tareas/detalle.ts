import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { ResumenIA } from '../../ui/resumen-ia';
import { dia } from '../gastos/modelos';
import { CamposTarea } from './formulario';
import { cuerpoDeTarea, type DetalleTarea, type OpcionesTarea, tareaNueva } from './modelos';

type Accion = 'tomar' | 'iniciar' | 'completar' | 'reabrir' | 'cancelar';

const ACCIONES: { accion: Accion; texto: string }[] = [
  { accion: 'tomar', texto: 'Tomar tarea' },
  { accion: 'iniciar', texto: 'Iniciar' },
  { accion: 'completar', texto: 'Completar' },
  { accion: 'reabrir', texto: 'Reabrir' },
  { accion: 'cancelar', texto: 'Cancelar tarea' },
];

/** Una tarea: estados, edición y comentarios (HU-036). */
@Component({
  selector: 'app-tarea',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, CamposTarea, ResumenIA],
  template: `
    <p><a routerLink="/tareas">Volver a tareas</a></p>
    <app-mensajes [envio]="envio" />

    @if (tarea(); as actual) {
      <h1 class="titulo mt-2">{{ actual.titulo }}</h1>
      <app-resumen-ia tipo="tarea" [objetoId]="actual.id" />
      <section class="tarjeta mt-3">
        <dl class="grid gap-3 break-words sm:grid-cols-2">
          <div>
            <dt class="text-sm text-slate-600">Estado</dt>
            <dd>
              <strong data-testid="estado">{{ actual.estado }}</strong>
              @if (actual.vencida) {
                <strong class="text-red-700">· Vencida</strong>
              }
            </dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Prioridad</dt>
            <dd>{{ actual.prioridad }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Fecha límite</dt>
            <dd>{{ fecha(actual.fechaLimite) }} · {{ actual.cumplimiento }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Responsable</dt>
            <dd>{{ actual.responsable?.nombre ?? 'Sin tomar' }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Área</dt>
            <dd>{{ actual.area?.nombre ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-sm text-slate-600">Creada por</dt>
            <dd>{{ actual.creadaPor.nombre }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="text-sm text-slate-600">Descripción</dt>
            <dd class="whitespace-pre-wrap">{{ actual.descripcion || '—' }}</dd>
          </div>
        </dl>
        @if (actual.entidad; as entidad) {
          <p class="mt-3">
            <a
              [routerLink]="[
                entidad.tipo === 'orden' ? '/ordenes-compra' : '/solicitudes',
                entidad.id,
              ]"
            >
              Ver la {{ entidad.tipo === 'orden' ? 'orden' : 'solicitud' }} asociada
            </a>
          </p>
        }
      </section>

      <div class="mt-3 flex flex-wrap gap-2">
        @for (opcion of disponibles(actual); track opcion.accion) {
          <button
            type="button"
            [class]="opcion.accion === 'cancelar' ? 'boton-peligro' : 'boton-primario'"
            [disabled]="envio.ocupado()"
            (click)="ejecutar(opcion.accion)"
          >
            {{ opcion.texto }}
          </button>
        }
        @if (actual.acciones.editar && !editando()) {
          <button type="button" class="boton-secundario" (click)="editar(actual)">Editar</button>
        }
      </div>

      @if (editando()) {
        <section class="tarjeta mt-4" aria-labelledby="t-editar">
          <h2 id="t-editar" class="text-lg font-semibold">Editar tarea</h2>
          <app-mensajes [envio]="edicionEnvio" />
          <form class="mt-3" (ngSubmit)="guardar()" novalidate>
            <app-campos-tarea [datos]="edicion" [opciones]="opciones()" [envio]="edicionEnvio" />
            <div class="mt-3 flex flex-wrap gap-2">
              <button type="submit" class="boton-primario" [disabled]="edicionEnvio.ocupado()">
                Guardar
              </button>
              <button type="button" class="boton-secundario" (click)="editando.set(false)">
                Descartar
              </button>
            </div>
          </form>
        </section>
      }

      <section class="tarjeta mt-4" aria-labelledby="t-comentarios">
        <h2 id="t-comentarios" class="text-lg font-semibold">Comentarios</h2>
        <ul class="divide-y divide-slate-200">
          @for (nota of actual.comentarios; track nota.id) {
            <li class="py-2 break-words">
              <p class="text-sm text-slate-600">
                {{ nota.autor.nombre }} · {{ nota.fecha | fecha }}
              </p>
              <p class="whitespace-pre-wrap">{{ nota.texto }}</p>
            </li>
          } @empty {
            <li class="py-2">Sin comentarios.</li>
          }
        </ul>
        @if (actual.acciones.comentar) {
          <app-mensajes [envio]="comentarioEnvio" />
          <form class="mt-2" (ngSubmit)="comentar()" novalidate>
            <app-campo etiqueta="Nuevo comentario" [error]="comentarioEnvio.errorDe('texto')">
              <textarea
                class="campo"
                rows="3"
                maxlength="2000"
                name="comentario"
                [(ngModel)]="comentario"
              ></textarea>
            </app-campo>
            <button
              type="submit"
              class="boton-secundario mt-2"
              [disabled]="comentarioEnvio.ocupado() || !comentario.trim()"
            >
              Comentar
            </button>
          </form>
        }
      </section>
    }
  `,
})
export class DetalleDeTarea {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly envio = new Envio();
  protected readonly edicionEnvio = new Envio();
  protected readonly comentarioEnvio = new Envio();
  protected readonly tarea = signal<DetalleTarea | null>(null);
  protected readonly opciones = signal<OpcionesTarea | null>(null);
  protected readonly editando = signal(false);
  protected readonly fecha = dia;
  protected edicion = tareaNueva();
  protected comentario = '';
  private id = '';

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parametros) => {
        this.id = parametros.get('id') ?? '';
        this.tarea.set(null);
        this.editando.set(false);
        void this.envio.ejecutar(() => this.cargar());
      });
  }

  private async cargar(): Promise<void> {
    this.tarea.set(await this.api.get<DetalleTarea>(`/tareas/${this.id}`));
  }

  protected disponibles(actual: DetalleTarea) {
    return ACCIONES.filter((a) => actual.acciones[a.accion]);
  }

  protected async ejecutar(accion: Accion): Promise<void> {
    if (accion === 'cancelar') {
      const confirmado = await this.confirmacion.pedir({
        titulo: 'Cancelar la tarea',
        texto: 'No podrá reabrirse.',
        accion: 'Cancelar tarea',
      });
      if (!confirmado) return;
    }
    const version = this.tarea()?.version;
    const hecho = await this.envio.ejecutar(async () => {
      await this.api.post(`/tareas/${this.id}/${accion}`, { version });
      await this.cargar();
    }, 'Tarea actualizada.');
    // Si otra persona llegó antes (409), se muestra el estado vigente.
    if (!hecho && this.envio.fallo()?.estado === 409) await this.cargar();
  }

  protected async editar(actual: DetalleTarea): Promise<void> {
    this.edicion = {
      titulo: actual.titulo,
      descripcion: actual.descripcion,
      prioridad: actual.prioridad,
      fechaLimite: actual.fechaLimite,
      asignada: actual.responsable ? `persona:${actual.responsable.id}` : `area:${actual.area?.id}`,
    };
    this.edicionEnvio.limpiar();
    await this.envio.ejecutar(async () => {
      this.opciones.set(await this.api.get<OpcionesTarea>('/tareas/opciones'));
      this.editando.set(true);
    });
  }

  protected async guardar(): Promise<void> {
    const version = this.tarea()?.version;
    const hecho = await this.edicionEnvio.ejecutar(async () => {
      await this.api.put(`/tareas/${this.id}`, { ...cuerpoDeTarea(this.edicion), version });
      await this.cargar();
    });
    if (!hecho) return;
    this.editando.set(false);
    this.envio.hecho.set('Tarea guardada.');
  }

  protected async comentar(): Promise<void> {
    await this.comentarioEnvio.ejecutar(async () => {
      await this.api.post(`/tareas/${this.id}/comentarios`, { texto: this.comentario });
      this.comentario = '';
      await this.cargar();
    });
  }
}
