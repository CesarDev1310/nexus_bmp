import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Exportar } from '../../ui/exportar';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import {
  type Activo,
  type Asiento,
  type Existencia,
  nombreTipo,
  type Persona,
  TIPOS_MOVIMIENTO,
} from '../inventario/modelos';

type Seccion = 'existencias' | 'movimientos' | 'activos';

type Movimiento = Asiento & { sku: string; producto: string };

interface Opciones {
  almacenes: Persona[];
  areas: Persona[];
  responsables: Persona[];
}

interface Filtro {
  desde: string;
  hasta: string;
  almacenId: string;
  areaId: string;
  responsableId: string;
  tipo: string;
  estado: string;
  bajoMinimo: boolean;
}

const RUTAS: Record<Seccion, string> = {
  existencias: '/inventario/existencias',
  movimientos: '/inventario/movimientos',
  activos: '/activos',
};

/** Qué filtros admite cada parte. */
const FILTROS: Record<Seccion, (keyof Filtro)[]> = {
  existencias: ['almacenId', 'bajoMinimo'],
  movimientos: ['desde', 'hasta', 'almacenId', 'responsableId', 'tipo'],
  activos: ['desde', 'hasta', 'areaId', 'responsableId', 'estado'],
};

const ESTADOS_ACTIVO = ['Disponible', 'Asignado', 'En mantenimiento', 'Dado de baja'];

const sinFiltro = (): Filtro => ({
  desde: '',
  hasta: '',
  almacenId: '',
  areaId: '',
  responsableId: '',
  tipo: '',
  estado: '',
  bajoMinimo: false,
});

/** Existencias, movimientos y activos (HU-085). */
@Component({
  selector: 'app-reporte-inventario',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Exportar, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Reporte de inventario</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3" (ngSubmit)="filtrar()" role="search">
      <app-campo class="col-span-2 lg:col-span-3 lg:max-w-xs" etiqueta="Ver">
        <select
          class="campo"
          name="seccion"
          [disabled]="envio.ocupado()"
          [ngModel]="seccion()"
          (ngModelChange)="cambiar($event)"
        >
          <option value="existencias">Existencias</option>
          <option value="movimientos">Movimientos</option>
          <option value="activos">Activos</option>
        </select>
      </app-campo>
      @if (admite('desde')) {
        <app-campo [etiqueta]="seccion() === 'activos' ? 'Alta desde' : 'Desde'">
          <input class="campo" type="date" name="desde" [(ngModel)]="filtro.desde" />
        </app-campo>
        <app-campo [etiqueta]="seccion() === 'activos' ? 'Alta hasta' : 'Hasta'">
          <input class="campo" type="date" name="hasta" [(ngModel)]="filtro.hasta" />
        </app-campo>
      }
      @if (admite('almacenId')) {
        <app-campo etiqueta="Almacén">
          <select class="campo" name="almacenId" [(ngModel)]="filtro.almacenId">
            <option value="">Todos</option>
            @for (item of opciones().almacenes; track item.id) {
              <option [value]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
      }
      @if (admite('areaId')) {
        <app-campo etiqueta="Área">
          <select class="campo" name="areaId" [(ngModel)]="filtro.areaId">
            <option value="">Todas</option>
            @for (item of opciones().areas; track item.id) {
              <option [value]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
      }
      @if (admite('responsableId')) {
        <app-campo etiqueta="Responsable">
          <select class="campo" name="responsableId" [(ngModel)]="filtro.responsableId">
            <option value="">Todos</option>
            @for (item of opciones().responsables; track item.id) {
              <option [value]="item.id">{{ item.nombre }}</option>
            }
          </select>
        </app-campo>
      }
      @if (admite('tipo')) {
        <app-campo etiqueta="Tipo de movimiento">
          <select class="campo" name="tipo" [(ngModel)]="filtro.tipo">
            <option value="">Todos</option>
            @for (item of tipos; track item[0]) {
              <option [value]="item[0]">{{ item[1] }}</option>
            }
          </select>
        </app-campo>
      }
      @if (admite('estado')) {
        <app-campo etiqueta="Estado">
          <select class="campo" name="estado" [(ngModel)]="filtro.estado">
            <option value="">Todos</option>
            @for (estado of estados; track estado) {
              <option [value]="estado">{{ estado }}</option>
            }
          </select>
        </app-campo>
      }
      @if (admite('bajoMinimo')) {
        <label class="flex min-h-11 items-center gap-2 self-end">
          <input type="checkbox" class="size-5" name="bajoMinimo" [(ngModel)]="filtro.bajoMinimo" />
          Solo bajo el mínimo
        </label>
      }
      <div class="col-span-2 lg:col-span-3">
        <button type="submit" class="boton-secundario">Filtrar</button>
      </div>
    </form>

    @if (acceso.puede('inventario', 'exportar')) {
      <app-exportar
        class="mt-3"
        [ruta]="'/inventario/reporte/' + seccion() + '/exportar'"
        [nombre]="seccion()"
        [criterios]="aplicado()"
      />
    }

    <p class="mt-3 text-sm text-slate-600" role="status">
      {{ total() }} {{ total() === 1 ? 'resultado' : 'resultados' }}
    </p>
    <ul class="tarjeta mt-2 divide-y divide-slate-200">
      @for (fila of existencias(); track fila.productoId + fila.almacenId) {
        <li class="py-2 break-words">
          <a [routerLink]="['/inventario/productos', fila.productoId]">{{ fila.producto }}</a>
          · {{ fila.sku }} · <strong>{{ fila.cantidad }} {{ fila.unidad }}</strong>
          <span class="block text-sm text-slate-600">
            {{ fila.almacen }}
            @if (fila.bajoMinimo) {
              · <span class="text-red-700">En el mínimo o por debajo</span>
            }
          </span>
        </li>
      }
      @for (fila of movimientos(); track fila.id) {
        <li class="py-2 break-words">
          {{ nombreTipo(fila.tipo) }} · {{ fila.producto }} ·
          <strong>{{ fila.cantidad }}</strong> (saldo {{ fila.saldo }})
          <span class="block text-sm text-slate-600">
            {{ fila.fecha | fecha: true }} · {{ fila.almacen }} · {{ fila.responsable }} ·
            {{ fila.motivo }}
          </span>
        </li>
      }
      @for (fila of activos(); track fila.id) {
        <li class="py-2 break-words">
          <a [routerLink]="['/activos', fila.id]">{{ fila.codigo }}</a>
          · {{ fila.descripcion }} · <strong>{{ fila.estado }}</strong>
          <span class="block text-sm text-slate-600">
            {{ fila.ubicacion || 'Sin ubicación' }} ·
            {{ fila.responsable?.nombre ?? 'Sin responsable' }}
          </span>
        </li>
      }
      @if (total() === 0 && !envio.ocupado()) {
        <li class="py-2">No hay resultados con ese criterio.</li>
      }
    </ul>
    <app-paginador [pagina]="pagina()" [total]="total()" [tamano]="20" (cambiar)="cargar($event)" />
  `,
})
export class ReporteInventario {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly seccion = signal<Seccion>('existencias');
  protected readonly aplicado = signal<Consulta>({});
  protected readonly opciones = signal<Opciones>({ almacenes: [], areas: [], responsables: [] });
  protected readonly existencias = signal<Existencia[]>([]);
  protected readonly movimientos = signal<Movimiento[]>([]);
  protected readonly activos = signal<Activo[]>([]);
  protected readonly total = signal(0);
  protected readonly pagina = signal(1);
  protected readonly tipos = Object.entries(TIPOS_MOVIMIENTO);
  protected readonly estados = ESTADOS_ACTIVO;
  protected readonly nombreTipo = nombreTipo;
  protected filtro = sinFiltro();

  constructor() {
    void this.iniciar();
  }

  private async iniciar(): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.opciones.set(await this.api.get<Opciones>('/inventario/reporte/filtros')),
    );
    await this.cargar(1);
  }

  protected admite(campo: keyof Filtro): boolean {
    return FILTROS[this.seccion()].includes(campo);
  }

  protected cambiar(seccion: Seccion): void {
    this.seccion.set(seccion);
    this.filtro = sinFiltro();
    this.aplicado.set({});
    this.vaciar();
    void this.cargar(1);
  }

  protected filtrar(): void {
    this.aplicado.set(
      Object.fromEntries(
        FILTROS[this.seccion()].map((c) => [c, this.filtro[c]]).filter(([, v]) => !!v),
      ) as Consulta,
    );
    void this.cargar(1);
  }

  private vaciar(): void {
    this.existencias.set([]);
    this.movimientos.set([]);
    this.activos.set([]);
    this.total.set(0);
  }

  protected async cargar(pagina: number): Promise<void> {
    const seccion = this.seccion();
    await this.envio.ejecutar(async () => {
      const datos = await this.api.get<Pagina<unknown>>(RUTAS[seccion], {
        ...this.aplicado(),
        pagina,
      });
      this.vaciar();
      if (seccion === 'existencias') this.existencias.set(datos.elementos as Existencia[]);
      if (seccion === 'movimientos') this.movimientos.set(datos.elementos as Movimiento[]);
      if (seccion === 'activos') this.activos.set(datos.elementos as Activo[]);
      this.total.set(datos.total);
      this.pagina.set(datos.pagina);
    });
  }
}
