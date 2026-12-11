import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, type Params, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../nucleo/acceso.service';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { FechaPipe } from '../nucleo/formato';
import { SesionService } from '../sesion/sesion.service';
import { Campo } from '../ui/campo';
import { Mensajes } from '../ui/mensajes';
import { Desviaciones } from './gastos/desviaciones';
import { StockMinimo } from './inventario/stock-minimo';
import type { Referencia } from './solicitudes/modelos';

interface Resumen {
  pendientes: number;
  observadas: number;
  aprobadas: number;
  rechazadas: number;
  vencidas: number;
  total: number;
  porAprobar: number;
  actualizado: string;
}

interface Tarjeta {
  titulo: string;
  valor: number;
  /** El estado que cuenta: al filtrar por otro, la tarjeta no aplica. */
  estado: string;
  filtro: Record<string, string>;
  nota?: string;
}

const FILTROS = ['desde', 'hasta', 'areaId', 'estado'] as const;
type Filtros = Partial<Record<(typeof FILTROS)[number], string>>;

/**
 * Resumen de solicitudes según lo que cada persona puede ver (HU-014), con filtros que se
 * trasladan al listado (HU-016). Los filtros viven en la dirección.
 */
@Component({
  selector: 'app-inicio',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, StockMinimo, Desviaciones],
  template: `
    @if (sesion.sesion(); as actual) {
      <h1 class="titulo">Hola, {{ actual.usuario.nombres }} {{ actual.usuario.apellidos }}</h1>
      <p class="mt-1 break-words text-slate-600">Este es el resumen de su espacio de trabajo.</p>
    }
    <app-mensajes [envio]="envio" />

    @if (acceso.puede('inventario')) {
      <app-stock-minimo class="mt-6" />
    }
    @if (acceso.vePresupuestos()) {
      <app-desviaciones class="mt-6" />
    }

    @if (!acceso.tiene('solicitudes')) {
      <p class="tarjeta mt-6">Todavía no hay módulos disponibles.</p>
    } @else {
      <h2 class="mt-8 text-lg font-semibold">Solicitudes</h2>
      <form
        class="tarjeta mt-2 grid grid-cols-2 gap-3 lg:grid-cols-5"
        role="search"
        aria-label="Filtros del panel"
        (ngSubmit)="aplicar()"
      >
        <app-campo etiqueta="Desde">
          <input class="campo" type="date" name="desde" [(ngModel)]="filtros.desde" />
        </app-campo>
        <app-campo etiqueta="Hasta">
          <input class="campo" type="date" name="hasta" [(ngModel)]="filtros.hasta" />
        </app-campo>
        @if (areas().length > 0) {
          <app-campo etiqueta="Área">
            <select class="campo" name="areaId" [(ngModel)]="filtros.areaId">
              <option [ngValue]="undefined">Todas</option>
              @for (area of areas(); track area.id) {
                <option [ngValue]="area.id">{{ area.nombre }}</option>
              }
            </select>
          </app-campo>
        }
        <app-campo etiqueta="Estado">
          <select class="campo" name="estado" [(ngModel)]="filtros.estado">
            <option [ngValue]="undefined">Todos</option>
            @for (estado of estados; track estado) {
              <option [ngValue]="estado">{{ estado }}</option>
            }
          </select>
        </app-campo>
        <div class="col-span-2 flex flex-wrap items-end gap-2 lg:col-span-1">
          <button type="submit" class="boton-primario">Aplicar</button>
          <a class="boton-secundario" routerLink="/" [queryParams]="{}">Limpiar</a>
        </div>
      </form>

      @if (resumen(); as cifras) {
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <p class="text-sm text-slate-600" role="status">
            Actualizado: {{ cifras.actualizado | fecha }}
          </p>
          <button
            type="button"
            class="boton-secundario"
            [disabled]="envio.ocupado()"
            (click)="cargar()"
          >
            Actualizar
          </button>
        </div>
        <ul class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          @for (tarjeta of tarjetas(cifras); track tarjeta.titulo) {
            <li>
              <a
                class="tarjeta block h-full transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                routerLink="/solicitudes"
                [queryParams]="tarjeta.filtro"
              >
                <span class="block text-sm font-medium text-slate-600">{{ tarjeta.titulo }}</span>
                <span class="mt-1 block text-3xl font-semibold text-blue-900 tabular-nums">
                  {{ tarjeta.valor }}
                </span>
                @if (tarjeta.nota) {
                  <span class="block text-sm text-slate-600">{{ tarjeta.nota }}</span>
                }
              </a>
            </li>
          }
        </ul>
        @if (cifras.total === 0 && cifras.porAprobar === 0) {
          <p class="mt-3">
            {{
              hayFiltros()
                ? 'No hay solicitudes con ese criterio.'
                : 'Todavía no hay solicitudes enviadas.'
            }}
          </p>
        }
      }
    }
  `,
})
export class Inicio {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly sesion = inject(SesionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly resumen = signal<Resumen | null>(null);
  protected readonly areas = signal<Referencia[]>([]);
  protected readonly estados = ['En revisión', 'Observada', 'Aprobada', 'Rechazada'];
  protected filtros: Filtros = {};
  /** Los filtros ya aplicados: los que dan las cifras y los enlaces. */
  private aplicados: Filtros = {};

  constructor() {
    if (!this.acceso.tiene('solicitudes')) return;
    void this.api
      .get<{ areas: Referencia[] }>('/solicitudes/opciones')
      .then((opciones) => this.areas.set(opciones.areas))
      .catch(() => undefined);
    inject(ActivatedRoute)
      .queryParams.pipe(takeUntilDestroyed())
      .subscribe((params) => this.leer(params));
  }

  private leer(params: Params): void {
    this.aplicados = Object.fromEntries(
      FILTROS.filter((f) => params[f]).map((f) => [f, String(params[f])]),
    );
    this.filtros = { ...this.aplicados };
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    const consulta = this.aplicados;
    try {
      const cifras = await this.api.get<Resumen>('/solicitudes/resumen', consulta);
      // Una respuesta atrasada no pisa a la del filtro vigente.
      if (consulta !== this.aplicados) return;
      this.resumen.set(cifras);
      this.envio.limpiar();
    } catch (error) {
      this.resumen.set(null);
      await this.envio.ejecutar(() => Promise.reject(error));
    }
  }

  protected aplicar(): void {
    const queryParams = Object.fromEntries(Object.entries(this.filtros).filter(([, v]) => !!v));
    void this.router.navigate(['/'], { queryParams });
  }

  protected hayFiltros(): boolean {
    return Object.keys(this.aplicados).length > 0;
  }

  protected tarjetas(cifras: Resumen): Tarjeta[] {
    const { estado, ...comunes } = this.aplicados;
    const lista: Tarjeta[] = [
      {
        titulo: 'Por aprobar',
        valor: cifras.porAprobar,
        estado: 'En revisión',
        filtro: { bandeja: 'por_aprobar' },
      },
      {
        titulo: 'Pendientes',
        valor: cifras.pendientes,
        estado: 'En revisión',
        filtro: { estado: 'En revisión' },
      },
      {
        titulo: 'Vencidas',
        valor: cifras.vencidas,
        estado: 'En revisión',
        filtro: { vencida: 'true' },
        nota: 'Incluidas en Pendientes',
      },
      {
        titulo: 'Observadas',
        valor: cifras.observadas,
        estado: 'Observada',
        filtro: { estado: 'Observada' },
      },
      {
        titulo: 'Aprobadas',
        valor: cifras.aprobadas,
        estado: 'Aprobada',
        filtro: { estado: 'Aprobada' },
      },
      {
        titulo: 'Rechazadas',
        valor: cifras.rechazadas,
        estado: 'Rechazada',
        filtro: { estado: 'Rechazada' },
      },
    ];
    return lista
      .filter((t) => !estado || t.estado === estado)
      .filter((t) => t.titulo !== 'Por aprobar' || t.valor > 0)
      .map((t) => ({ ...t, filtro: { ...(comunes as Record<string, string>), ...t.filtro } }));
  }
}
