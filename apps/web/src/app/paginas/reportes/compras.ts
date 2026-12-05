import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Exportar } from '../../ui/exportar';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { ESTADOS_ORDEN } from '../compras/modelos';
import { dia } from '../gastos/modelos';
import { ESTADOS, type Referencia } from '../solicitudes/modelos';

interface FilaCompra {
  clase: 'Solicitud' | 'Orden';
  id: string;
  codigo: string;
  fecha: string;
  area: Referencia | null;
  responsable: Referencia;
  proveedor: Referencia | null;
  estado: string;
  moneda: string;
  importe: string;
  importeBase: string;
}

const sinFiltro = () => ({
  desde: '',
  hasta: '',
  areaId: '',
  responsableId: '',
  proveedorId: '',
  estado: '',
});

/** Solicitudes de compra y órdenes (HU-082). */
@Component({
  selector: 'app-reporte-compras',
  imports: [FormsModule, RouterLink, Campo, Exportar, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Reporte de compras</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3" (ngSubmit)="filtrar()" role="search">
      <app-campo etiqueta="Desde">
        <input class="campo" type="date" name="desde" [(ngModel)]="filtro.desde" />
      </app-campo>
      <app-campo etiqueta="Hasta">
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
          @for (area of areas(); track area[0]) {
            <option [value]="area[0]">{{ area[1] }}</option>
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
      <app-campo
        etiqueta="Proveedor"
        ayuda="Al elegir uno quedan solo órdenes: las solicitudes no tienen proveedor."
      >
        <select class="campo" name="proveedorId" [(ngModel)]="filtro.proveedorId">
          <option value="">Todos</option>
          @for (proveedor of proveedores(); track proveedor[0]) {
            <option [value]="proveedor[0]">{{ proveedor[1] }}</option>
          }
        </select>
      </app-campo>
      <div class="col-span-2 lg:col-span-3">
        <button type="submit" class="boton-secundario">Filtrar</button>
      </div>
    </form>

    @if (acceso.puede('compras', 'exportar')) {
      <app-exportar
        class="mt-3"
        ruta="/ordenes-compra/reporte/exportar"
        nombre="compras"
        [criterios]="aplicado"
      />
    }

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'resultado' : 'resultados' }}
      </p>
      <ul class="tarjeta mt-2 divide-y divide-slate-200">
        @for (fila of datos.elementos; track fila.id) {
          <li class="py-2 break-words">
            {{ fila.clase }}
            <a
              [routerLink]="[fila.clase === 'Orden' ? '/ordenes-compra' : '/solicitudes', fila.id]"
              >{{ fila.codigo }}</a
            >
            · <strong>{{ fila.estado }}</strong> · {{ fecha(fila.fecha) }}
            <p class="text-sm">
              {{ fila.moneda }} {{ fila.importe }}
              @if (fila.moneda !== monedaBase()) {
                · {{ monedaBase() }} {{ fila.importeBase }}
              }
              @if (fila.proveedor) {
                · {{ fila.proveedor.nombre }}
              }
            </p>
            <p class="text-sm text-slate-600">
              {{ fila.area?.nombre ?? 'Sin área' }} · {{ fila.responsable.nombre }}
            </p>
          </li>
        } @empty {
          <li class="py-2">No hay compras con ese criterio.</li>
        }
      </ul>
      <app-paginador
        [pagina]="datos.pagina"
        [total]="datos.total"
        [tamano]="datos.tamano"
        (cambiar)="cargar($event)"
      />
    }
  `,
})
export class ReporteCompras {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<FilaCompra> | null>(null);
  protected readonly areas = signal<[string, string][]>([]);
  protected readonly responsables = signal<[string, string][]>([]);
  protected readonly proveedores = signal<[string, string][]>([]);
  protected readonly estados = [...new Set<string>([...ESTADOS, ...ESTADOS_ORDEN])];
  protected readonly fecha = dia;
  protected filtro = sinFiltro();
  protected aplicado: Consulta = {};

  constructor() {
    void this.cargar(1);
  }

  protected monedaBase(): string {
    return this.acceso.empresa()?.moneda ?? '';
  }

  protected filtrar(): void {
    this.aplicado = Object.fromEntries(Object.entries(this.filtro).filter(([, v]) => !!v));
    void this.cargar(1);
  }

  /** Las opciones de los filtros salen de lo que el propio reporte ya mostró. */
  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () => {
      const datos = await this.api.get<Pagina<FilaCompra>>('/ordenes-compra/reporte', {
        ...this.aplicado,
        pagina,
        tamano: 50,
      });
      this.lista.set(datos);
      const sumar = (
        lista: [string, string][],
        nuevas: (Referencia | null)[],
      ): [string, string][] => {
        const todas = new Map(lista);
        for (const r of nuevas) if (r) todas.set(r.id, r.nombre);
        return [...todas].sort((a, b) => a[1].localeCompare(b[1]));
      };
      this.areas.update((l) =>
        sumar(
          l,
          datos.elementos.map((f) => f.area),
        ),
      );
      this.responsables.update((l) =>
        sumar(
          l,
          datos.elementos.map((f) => f.responsable),
        ),
      );
      this.proveedores.update((l) =>
        sumar(
          l,
          datos.elementos.map((f) => f.proveedor),
        ),
      );
    });
  }
}
