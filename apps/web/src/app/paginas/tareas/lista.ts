import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Exportar } from '../../ui/exportar';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { dia } from '../gastos/modelos';
import { CamposTarea } from './formulario';
import {
  cuerpoDeTarea,
  ESTADOS_TAREA,
  type OpcionesTarea,
  type Tarea,
  tareaNueva,
} from './modelos';

const VISTAS = [
  { valor: '', texto: 'Todas' },
  { valor: 'pendientes', texto: 'Pendientes' },
  { valor: 'vencidas', texto: 'Vencidas' },
  { valor: 'completadas', texto: 'Completadas' },
];

const sinFiltro = () => ({
  buscar: '',
  desde: '',
  hasta: '',
  areaId: '',
  responsableId: '',
  estado: '',
});

/** Tareas, sus vistas y su reporte (HU-036 y HU-084). */
@Component({
  selector: 'app-tareas',
  imports: [FormsModule, RouterLink, Campo, Exportar, Mensajes, Paginador, CamposTarea],
  template: `
    <h1 class="titulo">Tareas</h1>
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('tareas', 'crear')) {
      @if (!creando()) {
        <p class="mt-3">
          <button type="button" class="boton-primario" (click)="creando.set(true)">
            Nueva tarea
          </button>
        </p>
      } @else {
        <section class="tarjeta mt-4" aria-labelledby="t-nueva">
          <h2 id="t-nueva" class="text-lg font-semibold">Nueva tarea</h2>
          @if (asociada) {
            <p class="text-sm text-slate-600">
              Quedará asociada a la {{ asociada.entidadTipo === 'orden' ? 'orden' : 'solicitud' }}
              desde la que llegó. Asociarla no da acceso a ella.
            </p>
          }
          <app-mensajes [envio]="alta" />
          <form class="mt-3" (ngSubmit)="crear()" novalidate>
            <app-campos-tarea [datos]="nueva" [opciones]="opciones()" [envio]="alta" />
            <div class="mt-3 flex flex-wrap gap-2">
              <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
                Crear tarea
              </button>
              <button type="button" class="boton-secundario" (click)="creando.set(false)">
                Cancelar
              </button>
            </div>
          </form>
        </section>
      }
    }

    <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Vistas">
      @for (opcion of vistas; track opcion.valor) {
        <button
          type="button"
          [class]="vista === opcion.valor ? 'boton-primario' : 'boton-secundario'"
          [attr.aria-pressed]="vista === opcion.valor"
          (click)="ver(opcion.valor)"
        >
          {{ opcion.texto }}
        </button>
      }
    </div>

    <form class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3" (ngSubmit)="filtrar()" role="search">
      <app-campo class="col-span-2 lg:col-span-3" etiqueta="Buscar por título o descripción">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="filtro.buscar" />
      </app-campo>
      <app-campo etiqueta="Fecha límite desde">
        <input class="campo" type="date" name="desde" [(ngModel)]="filtro.desde" />
      </app-campo>
      <app-campo etiqueta="Fecha límite hasta">
        <input class="campo" type="date" name="hasta" [(ngModel)]="filtro.hasta" />
      </app-campo>
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="filtro.estado">
          <option value="">Todos</option>
          @for (estado of estados; track estado) {
            <option [value]="estado">{{ estado }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Área">
        <select class="campo" name="areaId" [(ngModel)]="filtro.areaId">
          <option value="">Todas</option>
          @for (area of opciones()?.areas; track area.id) {
            <option [value]="area.id">{{ area.nombre }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Responsable">
        <select class="campo" name="responsableId" [(ngModel)]="filtro.responsableId">
          <option value="">Todos</option>
          @for (persona of opciones()?.responsables; track persona.id) {
            <option [value]="persona.id">{{ persona.nombre }}</option>
          }
        </select>
      </app-campo>
      <div class="flex items-end">
        <button type="submit" class="boton-secundario">Filtrar</button>
      </div>
    </form>

    @if (acceso.puede('tareas', 'exportar')) {
      <app-exportar class="mt-3" ruta="/tareas/exportar" nombre="tareas" [criterios]="aplicado" />
    }

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'resultado' : 'resultados' }}
      </p>
      <ul class="tarjeta mt-2 divide-y divide-slate-200">
        @for (tarea of datos.elementos; track tarea.id) {
          <li class="py-2 break-words">
            <a [routerLink]="tarea.id">{{ tarea.titulo }}</a>
            <p class="text-sm">
              <strong>{{ tarea.estado }}</strong> · Prioridad {{ tarea.prioridad }} · Límite
              {{ fecha(tarea.fechaLimite) }} · {{ tarea.cumplimiento }}
              @if (tarea.vencida) {
                <strong class="text-red-700">· Vencida</strong>
              }
            </p>
            <p class="text-sm text-slate-600">
              {{ tarea.responsable?.nombre ?? 'Sin tomar: ' + tarea.area?.nombre }}
            </p>
          </li>
        } @empty {
          <li class="py-2">No hay tareas con ese criterio.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Tareas {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Tarea> | null>(null);
  protected readonly opciones = signal<OpcionesTarea | null>(null);
  protected readonly creando = signal(false);
  protected readonly vistas = VISTAS;
  protected readonly estados = ESTADOS_TAREA;
  protected readonly fecha = dia;
  protected nueva = tareaNueva();
  protected filtro = sinFiltro();
  protected vista = 'pendientes';
  protected aplicado: Consulta = { vista: 'pendientes' };
  /** El registro desde el que se pidió crear la tarea (CA4). */
  protected asociada: { entidadTipo: string; entidadId: string } | null = null;
  private clave = crypto.randomUUID();

  constructor() {
    const consulta = inject(ActivatedRoute).snapshot.queryParamMap;
    const entidadTipo = consulta.get('entidadTipo');
    const entidadId = consulta.get('entidadId');
    if (entidadTipo && entidadId) {
      this.asociada = { entidadTipo, entidadId };
      this.creando.set(true);
    }
    void this.cargar(1);
    void this.api
      .get<OpcionesTarea>('/tareas/opciones')
      .then((o) => this.opciones.set(o))
      .catch(() => undefined);
  }

  protected ver(vista: string): void {
    this.vista = vista;
    this.filtrar();
  }

  protected filtrar(): void {
    this.aplicado = Object.fromEntries(
      Object.entries({ ...this.filtro, vista: this.vista }).filter(([, v]) => !!v),
    );
    void this.cargar(1);
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(await this.api.get<Pagina<Tarea>>('/tareas', { ...this.aplicado, pagina })),
    );
  }

  protected async crear(): Promise<void> {
    await this.alta.ejecutar(async () => {
      const { id } = await this.api.post<{ id: string }>(
        '/tareas',
        { ...cuerpoDeTarea(this.nueva), ...this.asociada },
        this.clave,
      );
      this.clave = crypto.randomUUID();
      await this.router.navigate(['/tareas', id]);
    });
  }
}
