import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Exportar } from '../../ui/exportar';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import type { TipoSolicitud } from '../solicitudes/modelos';
import { dia, ESTADOS_GASTO, type Gasto, type OpcionesGasto } from './modelos';

const sinFiltro = () => ({
  buscar: '',
  desde: '',
  hasta: '',
  areaId: '',
  categoriaId: '',
  centroCostoId: '',
  responsableId: '',
  estado: '',
});

/** Gastos y su reporte (HU-031, HU-062 y HU-083). */
@Component({
  selector: 'app-gastos',
  imports: [FormsModule, RouterLink, Campo, Exportar, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Gastos</h1>
    <app-mensajes [envio]="envio" />
    <div class="mt-3 flex flex-wrap gap-2">
      @if (acceso.puede('gastos', 'crear')) {
        <button type="button" class="boton-primario" [disabled]="alta.ocupado()" (click)="nuevo()">
          Nuevo gasto
        </button>
        <button
          type="button"
          class="boton-secundario"
          [disabled]="alta.ocupado()"
          (click)="nuevo('rendicion')"
        >
          Nueva rendición
        </button>
      }
      @if (administraCatalogo()) {
        <a class="boton-secundario" routerLink="/categorias-gasto">Categorías de gasto</a>
      }
    </div>
    <app-mensajes [envio]="alta" />

    <form class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" (ngSubmit)="filtrar()" role="search">
      <app-campo class="col-span-2" etiqueta="Buscar por código, asunto o proveedor">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="filtro.buscar" />
      </app-campo>
      <app-campo etiqueta="Desde">
        <input class="campo" type="date" name="desde" [(ngModel)]="filtro.desde" />
      </app-campo>
      <app-campo etiqueta="Hasta">
        <input class="campo" type="date" name="hasta" [(ngModel)]="filtro.hasta" />
      </app-campo>
      <app-campo etiqueta="Área">
        <select class="campo" name="areaId" [(ngModel)]="filtro.areaId">
          <option value="">Todas</option>
          @for (area of opciones()?.areas; track area.id) {
            <option [value]="area.id">{{ area.nombre }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Categoría">
        <select class="campo" name="categoriaId" [(ngModel)]="filtro.categoriaId">
          <option value="">Todas</option>
          @for (categoria of opciones()?.categorias; track categoria.id) {
            <option [value]="categoria.id">{{ categoria.nombre }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Responsable">
        <select class="campo" name="responsableId" [(ngModel)]="filtro.responsableId">
          <option value="">Todos</option>
          @for (persona of responsables(); track persona[0]) {
            <option [value]="persona[0]">{{ persona[1] }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="filtro.estado">
          <option value="">Todos</option>
          @for (estado of estados; track estado) {
            <option [value]="estado">{{ estado }}</option>
          }
        </select>
      </app-campo>
      <div class="col-span-2 lg:col-span-4">
        <button type="submit" class="boton-secundario">Filtrar</button>
      </div>
    </form>

    @if (acceso.puede('gastos', 'exportar')) {
      <app-exportar class="mt-3" ruta="/gastos/exportar" nombre="gastos" [criterios]="aplicado" />
    }

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'resultado' : 'resultados' }}
      </p>
      <ul class="tarjeta mt-2 divide-y divide-slate-200">
        @for (gasto of datos.elementos; track gasto.id) {
          <li class="py-2 break-words">
            <a [routerLink]="['/solicitudes', gasto.id]">
              {{ gasto.codigo ?? 'Borrador' }} · {{ gasto.asunto || 'Sin asunto' }}
            </a>
            <p class="text-sm">
              <strong>{{ gasto.estado }}</strong> · {{ fecha(gasto.fecha) }} ·
              {{ gasto.categoria?.nombre ?? 'Sin categoría' }} ·
              {{ gasto.centroCosto?.nombre ?? 'Sin centro de costo' }}
              @if (gasto.importeBase) {
                · {{ monedaBase() }} {{ gasto.importeBase }}
              }
            </p>
            <p class="text-sm text-slate-600">
              {{ gasto.proveedor ?? 'Sin proveedor' }} · {{ gasto.area?.nombre ?? 'Sin área' }} ·
              {{ gasto.responsable.nombre }}
            </p>
          </li>
        } @empty {
          <li class="py-2">No hay gastos con ese criterio.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }
  `,
})
export class Gastos {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Gasto> | null>(null);
  protected readonly opciones = signal<OpcionesGasto | null>(null);
  /** Los que ya aparecieron en la lista: no se pide un directorio aparte. */
  protected readonly responsables = signal<[string, string][]>([]);
  protected readonly estados = ESTADOS_GASTO;
  protected readonly fecha = dia;
  protected filtro = sinFiltro();
  protected aplicado: Consulta = {};
  /** La misma clave para que un reintento no cree dos borradores. */
  private readonly claves = {
    gasto: crypto.randomUUID(),
    rendicion: crypto.randomUUID(),
  };

  constructor() {
    void this.cargar(1);
    void this.api
      .get<OpcionesGasto>('/gastos/opciones')
      .then((o) => this.opciones.set(o))
      .catch(() => undefined);
  }

  protected monedaBase(): string {
    return this.acceso.empresa()?.moneda ?? '';
  }

  protected administraCatalogo(): boolean {
    return (
      this.acceso.puede('configuracion', 'editar') ||
      this.acceso.acceso()?.permisos['gastos.editar'] === 'empresa'
    );
  }

  protected filtrar(): void {
    this.aplicado = Object.fromEntries(Object.entries(this.filtro).filter(([, v]) => !!v));
    void this.cargar(1);
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () => {
      const datos = await this.api.get<Pagina<Gasto>>('/gastos', { ...this.aplicado, pagina });
      this.lista.set(datos);
      const conocidos = new Map(this.responsables());
      for (const g of datos.elementos) conocidos.set(g.responsable.id, g.responsable.nombre);
      this.responsables.set([...conocidos].sort((a, b) => a[1].localeCompare(b[1])));
    });
  }

  protected async nuevo(sistema: 'gasto' | 'rendicion' = 'gasto'): Promise<void> {
    await this.alta.ejecutar(async () => {
      const tipos = await this.api.todos<TipoSolicitud>('/tipos-solicitud');
      const tipo = tipos.find((t) => t.sistema === sistema && t.activo);
      if (!tipo) throw new Error('sin tipo');
      const { id } = await this.api.post<{ id: string }>(
        '/solicitudes',
        { tipoId: tipo.id },
        this.claves[sistema],
      );
      this.claves[sistema] = crypto.randomUUID();
      await this.router.navigate(['/solicitudes', id]);
    });
  }
}
