import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, type Params, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, guardarArchivo, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { type ElementoSolicitud, ESTADOS, type Referencia } from './modelos';

interface Opciones {
  tipos: Referencia[];
  areas: Referencia[];
  solicitantes: Referencia[];
  aprobadores: Referencia[];
}

const FILTROS = [
  'buscar',
  'tipoId',
  'estado',
  'desde',
  'hasta',
  'areaId',
  'solicitanteId',
  'aprobadorId',
  'pendienteDe',
  'vencida',
  'bandeja',
  'orden',
] as const;
type Filtros = Partial<Record<(typeof FILTROS)[number], string>>;

const ESPERA_EXPORTACION_MS = 3000;

/**
 * Listado, bandejas, filtros y exportación (HU-021, HU-042 y HU-058). Los filtros viven en la
 * dirección: las tarjetas del inicio enlazan a ellos.
 */
@Component({
  selector: 'app-solicitudes',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Solicitudes</h1>
    <app-mensajes [envio]="envio" />

    <nav class="mt-3 flex flex-wrap gap-2" aria-label="Bandejas">
      @for (bandeja of bandejas(); track bandeja.texto) {
        <a
          class="boton-secundario"
          [class.bg-blue-100]="(filtros.bandeja ?? '') === bandeja.valor"
          [attr.aria-current]="(filtros.bandeja ?? '') === bandeja.valor ? 'page' : null"
          [routerLink]="[]"
          [queryParams]="bandeja.valor ? { bandeja: bandeja.valor } : {}"
        >
          {{ bandeja.texto }}
        </a>
      }
    </nav>

    <details class="tarjeta mt-3" [open]="hayFiltros()">
      <summary class="min-h-6 cursor-pointer font-medium">Filtros</summary>
      <form
        class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        role="search"
        (ngSubmit)="aplicar()"
      >
        <app-campo etiqueta="Código o asunto">
          <input class="campo" name="buscar" maxlength="150" [(ngModel)]="filtros.buscar" />
        </app-campo>
        <app-campo etiqueta="Tipo">
          <select class="campo" name="tipoId" [(ngModel)]="filtros.tipoId">
            <option [ngValue]="undefined">Todos</option>
            @for (item of opciones().tipos; track item.id) {
              <option [ngValue]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
        <app-campo etiqueta="Estado">
          <select class="campo" name="estado" [(ngModel)]="filtros.estado">
            <option [ngValue]="undefined">Todos</option>
            @for (estado of estados; track estado) {
              <option [ngValue]="estado">{{ estado }}</option>
            }
          </select>
        </app-campo>
        <app-campo etiqueta="Vencidas">
          <select class="campo" name="vencida" [(ngModel)]="filtros.vencida">
            <option [ngValue]="undefined">Todas</option>
            <option value="true">Solo vencidas</option>
          </select>
        </app-campo>
        <app-campo etiqueta="Desde">
          <input class="campo" type="date" name="desde" [(ngModel)]="filtros.desde" />
        </app-campo>
        <app-campo etiqueta="Hasta">
          <input class="campo" type="date" name="hasta" [(ngModel)]="filtros.hasta" />
        </app-campo>
        @if (opciones().areas.length > 0) {
          <app-campo etiqueta="Área">
            <select class="campo" name="areaId" [(ngModel)]="filtros.areaId">
              <option [ngValue]="undefined">Todas</option>
              @for (item of opciones().areas; track item.id) {
                <option [ngValue]="item.id">{{ item.nombre }}</option>
              }
            </select>
          </app-campo>
        }
        @if (opciones().solicitantes.length > 1) {
          <app-campo etiqueta="Solicitante">
            <select class="campo" name="solicitanteId" [(ngModel)]="filtros.solicitanteId">
              <option [ngValue]="undefined">Todos</option>
              @for (item of opciones().solicitantes; track item.id) {
                <option [ngValue]="item.id">{{ item.nombre }}</option>
              }
            </select>
          </app-campo>
        }
        @if (opciones().aprobadores.length > 0) {
          <app-campo etiqueta="Aprobador">
            <select class="campo" name="aprobadorId" [(ngModel)]="filtros.aprobadorId">
              <option [ngValue]="undefined">Todos</option>
              @for (item of opciones().aprobadores; track item.id) {
                <option [ngValue]="item.id">{{ item.nombre }}</option>
              }
            </select>
          </app-campo>
        }
        <app-campo etiqueta="Orden">
          <select class="campo" name="orden" [(ngModel)]="filtros.orden">
            <option [ngValue]="undefined">Más recientes</option>
            <option value="antiguo">Más antiguas</option>
            <option value="codigo">Código ascendente</option>
            <option value="codigo_desc">Código descendente</option>
          </select>
        </app-campo>
        <div class="flex flex-wrap items-end gap-2">
          <button type="submit" class="boton-primario">Aplicar</button>
          <a class="boton-secundario" [routerLink]="[]" [queryParams]="{}">Limpiar</a>
        </div>
      </form>
    </details>

    @if (filtros.pendienteDe) {
      <p class="mt-3">Mostrando las aprobaciones pendientes de una persona.</p>
    }

    @if (acceso.puede('solicitudes', 'exportar') && !filtros.bandeja) {
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="boton-secundario"
          [disabled]="exportacion.ocupado()"
          (click)="exportar('xlsx')"
        >
          Exportar XLSX
        </button>
        <button
          type="button"
          class="boton-secundario"
          [disabled]="exportacion.ocupado()"
          (click)="exportar('csv')"
        >
          Exportar CSV
        </button>
        @if (generando()) {
          <p role="status">Generando el archivo. Se descargará al terminar.</p>
        }
      </div>
      <app-mensajes [envio]="exportacion" />
    }

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'resultado' : 'resultados' }}
      </p>
      @if (datos.total === 0) {
        <p class="tarjeta mt-2">No hay solicitudes con ese criterio.</p>
      } @else {
        <ul class="tarjeta mt-2 divide-y divide-slate-200">
          @for (item of datos.elementos; track item.id) {
            <li class="py-3 break-words">
              <p>
                <a [routerLink]="['/solicitudes', item.id]">
                  {{ item.codigo ?? 'Borrador' }} · {{ item.asunto || 'Sin asunto' }}
                </a>
              </p>
              <p class="text-sm text-slate-700">
                {{ item.tipo.nombre }} · {{ item.estado }} · {{ item.solicitante.nombre }}
                @if (item.importe) {
                  · {{ item.moneda }} {{ item.importe }}
                }
                · {{ item.fechaEnvio ?? item.fechaCreacion | fecha }}
              </p>
              @if (item.estado === 'En revisión') {
                <p class="text-sm text-slate-700">
                  Pendiente de: {{ nombres(item.aprobadores) || 'sin aprobador' }}
                  @if (item.vencida) {
                    <strong class="text-red-700">· Vencida</strong>
                  }
                </p>
              }
            </li>
          }
        </ul>
        <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="irA($event)" />
      }
    }
  `,
})
export class ListaSolicitudes {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  protected readonly acceso = inject(AccesoService);

  protected readonly estados = ESTADOS;
  protected readonly envio = new Envio();
  protected readonly exportacion = new Envio();
  protected readonly generando = signal(false);
  protected readonly lista = signal<Pagina<ElementoSolicitud> | null>(null);
  protected readonly opciones = signal<Opciones>({
    tipos: [],
    areas: [],
    solicitantes: [],
    aprobadores: [],
  });
  protected filtros: Filtros = {};
  private consulta: Consulta = {};
  private destruida = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruida = true));
    void this.envio.ejecutar(async () =>
      this.opciones.set(await this.api.get<Opciones>('/solicitudes/opciones')),
    );
    this.ruta.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => this.leer(params));
  }

  private leer(params: Params): void {
    this.filtros = Object.fromEntries(
      FILTROS.filter((f) => params[f]).map((f) => [f, String(params[f])]),
    );
    this.consulta = { ...this.filtros, pagina: Number(params['pagina'] ?? 1) };
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    const consulta = this.consulta;
    try {
      const datos = await this.api.get<Pagina<ElementoSolicitud>>('/solicitudes', consulta);
      // Una respuesta atrasada no pisa a la del filtro vigente.
      if (consulta === this.consulta) this.lista.set(datos);
    } catch (error) {
      await this.envio.ejecutar(() => Promise.reject(error));
    }
  }

  protected bandejas() {
    const administra = this.acceso.acceso()?.permisos['solicitudes.eliminar'] === 'empresa';
    return [
      { valor: '', texto: 'Todas' },
      { valor: 'por_aprobar', texto: 'Por aprobar' },
      ...(administra ? [{ valor: 'sin_aprobador', texto: 'Sin aprobador' }] : []),
    ];
  }

  protected hayFiltros(): boolean {
    return Object.keys(this.filtros).some((f) => f !== 'bandeja');
  }

  protected nombres(lista: Referencia[]): string {
    return lista.map((r) => r.nombre).join(', ');
  }

  protected aplicar(): void {
    const queryParams = Object.fromEntries(Object.entries(this.filtros).filter(([, v]) => !!v));
    void this.router.navigate([], { relativeTo: this.ruta, queryParams });
  }

  protected irA(pagina: number): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina },
      queryParamsHandling: 'merge',
    });
  }

  /** Exporta lo que dice el filtro aplicado, no lo que se esté escribiendo. */
  protected async exportar(formato: 'csv' | 'xlsx'): Promise<void> {
    const criterios = Object.fromEntries(
      Object.entries(this.consulta)
        .filter(([clave]) => clave !== 'pagina')
        .map(([clave, valor]) => [clave, clave === 'vencida' ? valor === 'true' : valor]),
    );
    const nombre = `solicitudes.${formato}`;
    await this.exportacion.ejecutar(async () => {
      const respuesta = await this.api.archivo('/solicitudes/exportar', { ...criterios, formato });
      if (respuesta.estado !== 202) {
        guardarArchivo(respuesta.contenido, nombre);
        return;
      }
      const { exportacionId } = JSON.parse(await respuesta.contenido.text()) as {
        exportacionId: string;
      };
      this.generando.set(true);
      try {
        const base = `/solicitudes/exportaciones/${exportacionId}`;
        let estado = 'Pendiente';
        while (estado === 'Pendiente' && !this.destruida) {
          await new Promise((resolver) => setTimeout(resolver, ESPERA_EXPORTACION_MS));
          ({ estado } = await this.api.get<{ estado: string }>(base));
        }
        if (estado === 'Lista') {
          guardarArchivo((await this.api.archivo(`${base}/archivo`)).contenido, nombre);
        } else if (!this.destruida) {
          throw new Error('La exportación falló.');
        }
      } finally {
        this.generando.set(false);
      }
    });
  }
}
