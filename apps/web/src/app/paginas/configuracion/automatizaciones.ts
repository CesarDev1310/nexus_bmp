import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { ESTADOS, type TipoSolicitud } from '../solicitudes/modelos';
import { Ejecuciones } from './ejecuciones';
import type { Persona } from './empresa';

type Entidad = 'solicitud' | 'tarea';

interface Opcion {
  id: string;
  nombre: string;
}

interface Condicion {
  campo: string;
  operador: string;
  valor: string;
}

interface Accion {
  tipo: string;
  mensaje?: string;
  usuarioId?: string | null;
  rolId?: string | null;
  titulo?: string;
  descripcion?: string;
  prioridad?: string;
  diasPlazo?: number;
  responsableId?: string | null;
  areaId?: string | null;
  tipoId?: string;
  asunto?: string;
}

interface Regla {
  id: string | null;
  nombre: string;
  entidad: Entidad;
  evento: string;
  condiciones: Condicion[];
  accion: Accion;
  activa: boolean;
  version: number;
}

const EVENTOS: Record<string, string> = {
  creacion: 'Se crea',
  actualizacion: 'Se actualiza',
  cambio_estado: 'Cambia de estado',
};

const ACCIONES: Record<string, string> = {
  notificar: 'Notificar',
  crear_tarea: 'Crear una tarea',
  asignar_tarea: 'Asignar la tarea',
  iniciar_flujo: 'Iniciar un flujo de aprobación',
};

const CAMPOS: Record<Entidad, Record<string, string>> = {
  solicitud: { estado: 'Estado', tipoId: 'Tipo', areaId: 'Área', importe: 'Importe' },
  tarea: {
    estado: 'Estado',
    prioridad: 'Prioridad',
    areaId: 'Área',
    responsableId: 'Responsable',
  },
};

const PRIORIDADES = ['Baja', 'Media', 'Alta'];
const ESTADOS_TAREA = ['Pendiente', 'En progreso', 'Completada', 'Cancelada'];

const opciones = (valores: readonly string[]): Opcion[] =>
  valores.map((v) => ({ id: v, nombre: v }));

const nueva = (): Regla => ({
  id: null,
  nombre: '',
  entidad: 'solicitud',
  evento: 'cambio_estado',
  condiciones: [],
  accion: { tipo: 'notificar' },
  activa: true,
  version: 1,
});

/** Reglas de evento, condición y acción (HU-038). */
@Component({
  selector: 'app-automatizaciones',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Ejecuciones],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Automatizaciones</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (regla of reglas(); track regla.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="min-w-0 break-words">
            <strong>{{ regla.nombre }}</strong>
            · {{ regla.activa ? 'Activa' : 'Inactiva' }}
            <span class="block text-sm text-slate-600">
              {{ eventos[regla.evento] }} una {{ regla.entidad }} →
              {{ acciones[regla.accion.tipo] }}
            </span>
          </span>
          <span class="flex flex-wrap gap-2">
            <button
              type="button"
              class="boton-secundario"
              [attr.aria-label]="'Editar ' + regla.nombre"
              (click)="editar(regla)"
            >
              Editar
            </button>
            <button
              type="button"
              class="boton-secundario"
              [attr.aria-label]="(regla.activa ? 'Desactivar ' : 'Activar ') + regla.nombre"
              (click)="alternar(regla)"
            >
              {{ regla.activa ? 'Desactivar' : 'Activar' }}
            </button>
          </span>
        </li>
      } @empty {
        <li class="py-2">Todavía no hay reglas.</li>
      }
    </ul>

    <section class="tarjeta mt-4" aria-labelledby="t-regla">
      <h2 id="t-regla" class="text-lg font-semibold">
        {{ edicion.id ? 'Editar regla' : 'Nueva regla' }}
      </h2>
      <p class="text-sm text-slate-600">
        La acción se ejecuta con los permisos de quien guarda la regla.
      </p>
      <app-mensajes [envio]="guardado" />
      <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
        <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
          <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
        </app-campo>
        <app-campo etiqueta="Sobre">
          <select
            class="campo"
            name="entidad"
            [ngModel]="edicion.entidad"
            (ngModelChange)="cambiarEntidad($event)"
          >
            <option value="solicitud">Solicitudes</option>
            <option value="tarea">Tareas</option>
          </select>
        </app-campo>
        <app-campo etiqueta="Cuándo">
          <select class="campo" name="evento" [(ngModel)]="edicion.evento">
            @for (evento of claves(eventos); track evento) {
              <option [value]="evento">{{ eventos[evento] }}</option>
            }
          </select>
        </app-campo>
        <app-campo etiqueta="Entonces" [error]="guardado.errorDe('tipo')">
          <select class="campo" name="tipo" [(ngModel)]="edicion.accion.tipo">
            @for (tipo of claves(acciones); track tipo) {
              @if (tipo !== 'asignar_tarea' || edicion.entidad === 'tarea') {
                <option [value]="tipo">{{ acciones[tipo] }}</option>
              }
            }
          </select>
        </app-campo>

        <fieldset class="grid gap-3 sm:col-span-2">
          <legend class="font-medium">Condiciones (deben cumplirse todas)</legend>
          @if (guardado.errorDe('condiciones'); as error) {
            <p class="text-sm text-red-700">{{ error }}</p>
          }
          @for (condicion of edicion.condiciones; track condicion; let i = $index) {
            <div class="grid gap-3 sm:grid-cols-4">
              <app-campo [etiqueta]="'Dato ' + (i + 1)">
                <select
                  class="campo"
                  [name]="'campo-' + i"
                  [(ngModel)]="condicion.campo"
                  (ngModelChange)="reiniciar(condicion)"
                >
                  @for (campo of claves(campos[edicion.entidad]); track campo) {
                    <option [value]="campo">{{ campos[edicion.entidad][campo] }}</option>
                  }
                </select>
              </app-campo>
              <app-campo [etiqueta]="'Comparación ' + (i + 1)">
                <select class="campo" [name]="'operador-' + i" [(ngModel)]="condicion.operador">
                  <option value="igual">Es</option>
                  <option value="distinto">No es</option>
                  @if (condicion.campo === 'importe') {
                    <option value="mayor_igual">Es al menos</option>
                    <option value="menor_igual">Es como máximo</option>
                  }
                </select>
              </app-campo>
              <app-campo [etiqueta]="'Valor ' + (i + 1)">
                @if (condicion.campo === 'importe') {
                  <input
                    class="campo"
                    inputmode="decimal"
                    [name]="'valor-' + i"
                    [(ngModel)]="condicion.valor"
                  />
                } @else {
                  <select class="campo" [name]="'valor-' + i" [(ngModel)]="condicion.valor">
                    <option value="">Seleccione</option>
                    @for (opcion of valoresDe(condicion.campo); track opcion.id) {
                      <option [value]="opcion.id">{{ opcion.nombre }}</option>
                    }
                  </select>
                }
              </app-campo>
              <button type="button" class="boton-secundario self-end" (click)="quitar(i)">
                Quitar
              </button>
            </div>
          }
          @if (edicion.condiciones.length < 5) {
            <div>
              <button type="button" class="boton-secundario" (click)="agregar()">
                Agregar condición
              </button>
            </div>
          }
        </fieldset>

        @switch (edicion.accion.tipo) {
          @case ('notificar') {
            <app-campo
              class="sm:col-span-2"
              etiqueta="Mensaje"
              [obligatorio]="true"
              [error]="guardado.errorDe('mensaje')"
            >
              <input
                class="campo"
                name="mensaje"
                maxlength="150"
                [(ngModel)]="edicion.accion.mensaje"
              />
            </app-campo>
            <app-campo etiqueta="A una persona" [error]="guardado.errorDe('usuarioId')">
              <select class="campo" name="usuarioId" [(ngModel)]="edicion.accion.usuarioId">
                <option [ngValue]="undefined">Ninguna</option>
                @for (persona of personas(); track persona.id) {
                  <option [ngValue]="persona.id">{{ persona.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="O a un rol" [error]="guardado.errorDe('rolId')">
              <select class="campo" name="rolId" [(ngModel)]="edicion.accion.rolId">
                <option [ngValue]="undefined">Ninguno</option>
                @for (rol of roles(); track rol.id) {
                  <option [ngValue]="rol.id">{{ rol.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          @case ('crear_tarea') {
            <app-campo
              etiqueta="Título de la tarea"
              [obligatorio]="true"
              [error]="guardado.errorDe('titulo')"
            >
              <input
                class="campo"
                name="titulo"
                maxlength="150"
                [(ngModel)]="edicion.accion.titulo"
              />
            </app-campo>
            <app-campo etiqueta="Descripción">
              <input class="campo" name="descripcion" [(ngModel)]="edicion.accion.descripcion" />
            </app-campo>
            <app-campo
              etiqueta="Prioridad"
              [obligatorio]="true"
              [error]="guardado.errorDe('prioridad')"
            >
              <select class="campo" name="prioridad" [(ngModel)]="edicion.accion.prioridad">
                @for (prioridad of prioridades; track prioridad) {
                  <option [ngValue]="prioridad">{{ prioridad }}</option>
                }
              </select>
            </app-campo>
            <app-campo
              etiqueta="Días de plazo"
              [obligatorio]="true"
              [error]="guardado.errorDe('diasPlazo')"
            >
              <input
                type="number"
                class="campo"
                min="0"
                max="365"
                name="diasPlazo"
                [(ngModel)]="edicion.accion.diasPlazo"
              />
            </app-campo>
            <app-campo etiqueta="Responsable" [error]="guardado.errorDe('responsableId')">
              <select class="campo" name="responsableId" [(ngModel)]="edicion.accion.responsableId">
                <option [ngValue]="undefined">Ninguno</option>
                @for (persona of personas(); track persona.id) {
                  <option [ngValue]="persona.id">{{ persona.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="O un área" [error]="guardado.errorDe('areaId')">
              <select class="campo" name="areaId" [(ngModel)]="edicion.accion.areaId">
                <option [ngValue]="undefined">Ninguna</option>
                @for (area of areas(); track area.id) {
                  <option [ngValue]="area.id">{{ area.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          @case ('asignar_tarea') {
            <app-campo
              etiqueta="Asignar a"
              [obligatorio]="true"
              [error]="guardado.errorDe('responsableId')"
            >
              <select class="campo" name="asignado" [(ngModel)]="edicion.accion.responsableId">
                <option [ngValue]="undefined">Seleccione</option>
                @for (persona of personas(); track persona.id) {
                  <option [ngValue]="persona.id">{{ persona.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          @case ('iniciar_flujo') {
            <app-campo
              etiqueta="Tipo de solicitud"
              ayuda="Debe poder enviarse solo con el asunto."
              [obligatorio]="true"
              [error]="guardado.errorDe('tipoId')"
            >
              <select class="campo" name="tipoId" [(ngModel)]="edicion.accion.tipoId">
                <option [ngValue]="undefined">Seleccione</option>
                @for (tipo of tipos(); track tipo.id) {
                  <option [ngValue]="tipo.id">{{ tipo.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="Asunto" [obligatorio]="true" [error]="guardado.errorDe('asunto')">
              <input
                class="campo"
                name="asunto"
                maxlength="150"
                [(ngModel)]="edicion.accion.asunto"
              />
            </app-campo>
          }
        }

        <label class="flex min-h-11 items-center gap-2">
          <input type="checkbox" class="size-6" name="activa" [(ngModel)]="edicion.activa" />
          Activa
        </label>
        <div class="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
            Guardar regla
          </button>
          @if (edicion.id) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>
    </section>

    <app-ejecuciones class="mt-4" />
  `,
})
export class Automatizaciones {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly reglas = signal<Regla[]>([]);
  protected readonly personas = signal<Opcion[]>([]);
  protected readonly roles = signal<Opcion[]>([]);
  protected readonly areas = signal<Opcion[]>([]);
  protected readonly tipos = signal<Opcion[]>([]);
  protected readonly eventos = EVENTOS;
  protected readonly acciones = ACCIONES;
  protected readonly campos = CAMPOS;
  protected readonly prioridades = PRIORIDADES;
  protected readonly claves = Object.keys;
  protected edicion = nueva();

  constructor() {
    void this.envio.ejecutar(async () => {
      const [personas, roles, areas, tipos] = await Promise.all([
        this.api.todos<Persona>('/usuarios', { estado: 'Activo' }),
        this.api.get<Opcion[]>('/roles'),
        this.api.get<(Opcion & { activa: boolean })[]>('/areas'),
        this.api.todos<TipoSolicitud>('/tipos-solicitud'),
      ]);
      this.personas.set(personas.map((p) => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}` })));
      this.roles.set(roles);
      this.areas.set(areas.filter((a) => a.activa));
      this.tipos.set(tipos.filter((t) => t.activo));
      await this.cargar();
    });
  }

  private async cargar(): Promise<void> {
    this.reglas.set(await this.api.get<Regla[]>('/automatizaciones/reglas'));
  }

  protected valoresDe(campo: string): Opcion[] {
    switch (campo) {
      case 'estado':
        return opciones(this.edicion.entidad === 'tarea' ? ESTADOS_TAREA : ESTADOS);
      case 'prioridad':
        return opciones(PRIORIDADES);
      case 'tipoId':
        return this.tipos();
      case 'areaId':
        return this.areas();
      default:
        return this.personas();
    }
  }

  protected cambiarEntidad(entidad: Entidad): void {
    this.edicion.entidad = entidad;
    this.edicion.condiciones = [];
    if (entidad !== 'tarea' && this.edicion.accion.tipo === 'asignar_tarea') {
      this.edicion.accion.tipo = 'notificar';
    }
  }

  protected agregar(): void {
    this.edicion.condiciones.push({ campo: 'estado', operador: 'igual', valor: '' });
  }

  protected quitar(indice: number): void {
    this.edicion.condiciones.splice(indice, 1);
  }

  protected reiniciar(condicion: Condicion): void {
    condicion.operador = 'igual';
    condicion.valor = '';
  }

  protected editar(regla: Regla): void {
    this.guardado.limpiar();
    const copia = structuredClone(regla);
    // El servidor guarda como nulo lo no elegido; los selectores usan sin definir.
    copia.accion = Object.fromEntries(
      Object.entries(copia.accion).filter(([, valor]) => valor !== null),
    ) as unknown as Accion;
    this.edicion = copia;
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nueva();
  }

  protected async alternar(regla: Regla): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.put(`/automatizaciones/reglas/${regla.id}`, {
        ...this.cuerpo({ ...regla, activa: !regla.activa }),
        version: regla.version,
      });
      if (this.edicion.id === regla.id) this.edicion = nueva();
      await this.cargar();
    }, 'Guardado.');
  }

  protected async guardar(): Promise<void> {
    const { id, version } = this.edicion;
    const datos = this.cuerpo(this.edicion);
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/automatizaciones/reglas/${id}`, { ...datos, version });
      else await this.api.post('/automatizaciones/reglas', datos);
      this.edicion = nueva();
      await this.cargar();
    }, 'Guardado.');
  }

  private cuerpo({ nombre, entidad, evento, condiciones, accion, activa }: Regla) {
    return { nombre, entidad, evento, condiciones, accion, activa };
  }
}
