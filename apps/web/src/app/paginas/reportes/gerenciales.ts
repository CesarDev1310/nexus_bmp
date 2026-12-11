import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { type Barra, Barras } from '../../ui/barras';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { ResumenIA } from '../../ui/resumen-ia';

interface Total {
  nombre: string;
  total: string;
}

interface Gasto {
  moneda: string;
  total: string;
  porMes: Total[];
  porArea: Total[];
  porCategoria: Total[];
}

interface Compra {
  moneda: string;
  emitido: string;
  porEstado: { estado: string; cantidad: number; total: string }[];
}

/** Gasto aprobado y órdenes de compra en moneda base (HU-015). */
@Component({
  selector: 'app-indicadores-gerenciales',
  imports: [FormsModule, Barras, Campo, Mensajes, ResumenIA],
  template: `
    <h1 class="titulo">Gastos y compras</h1>
    @if (acceso.puede('gastos')) {
      <app-resumen-ia tipo="reporte" objetoId="gastos" />
    }
    <app-mensajes [envio]="envio" />

    <form class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" (ngSubmit)="cargar()" role="search">
      <app-campo etiqueta="Desde" [error]="envio.errorDe('desde')">
        <input class="campo" type="date" name="desde" [(ngModel)]="desde" />
      </app-campo>
      <app-campo etiqueta="Hasta" [error]="envio.errorDe('hasta')">
        <input class="campo" type="date" name="hasta" [(ngModel)]="hasta" />
      </app-campo>
      <div class="col-span-2 flex items-end sm:col-span-1">
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">Consultar</button>
      </div>
    </form>

    @if (gastos(); as g) {
      <section class="mt-4" aria-labelledby="t-gastos">
        <h2 id="t-gastos" class="text-lg font-semibold">Gasto aprobado</h2>
        <p class="text-3xl font-semibold" data-testid="gasto-total">{{ g.moneda }} {{ g.total }}</p>
        <div class="mt-2 grid gap-4 lg:grid-cols-3">
          @for (grupo of grupos(g); track grupo.titulo) {
            <section class="tarjeta min-w-0" [attr.aria-label]="grupo.titulo">
              <h3 class="font-medium">{{ grupo.titulo }}</h3>
              <app-barras [barras]="grupo.barras" />
            </section>
          }
        </div>
      </section>
    }

    @if (compras(); as c) {
      <section class="mt-6" aria-labelledby="t-compras">
        <h2 id="t-compras" class="text-lg font-semibold">Órdenes de compra</h2>
        <p>
          Monto emitido:
          <strong class="text-xl" data-testid="monto-emitido">
            {{ c.moneda }} {{ c.emitido }}
          </strong>
        </p>
        <section class="tarjeta mt-2" aria-label="Órdenes por estado">
          <h3 class="font-medium">Órdenes por estado</h3>
          <app-barras [barras]="estados(c)" />
        </section>
      </section>
    }
  `,
})
export class IndicadoresGerenciales {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly gastos = signal<Gasto | null>(null);
  protected readonly compras = signal<Compra | null>(null);
  protected desde = '';
  protected hasta = '';

  constructor() {
    void this.cargar();
  }

  /** Cada parte aparece solo con su módulo y permiso (CA3). */
  protected async cargar(): Promise<void> {
    const periodo = { desde: this.desde, hasta: this.hasta };
    await this.envio.ejecutar(async () => {
      this.gastos.set(null);
      this.compras.set(null);
      await this.acceso.cargar();
      if (this.acceso.puede('gastos')) {
        this.gastos.set(await this.api.get<Gasto>('/gastos/indicadores', periodo));
      }
      if (this.acceso.puede('compras')) {
        this.compras.set(await this.api.get<Compra>('/ordenes-compra/indicadores', periodo));
      }
    });
  }

  protected grupos(g: Gasto): { titulo: string; barras: Barra[] }[] {
    const barras = (filas: Total[]) =>
      filas.map((f) => ({
        nombre: f.nombre,
        valor: Number(f.total),
        texto: `${g.moneda} ${f.total}`,
      }));
    return [
      { titulo: 'Por mes', barras: barras(g.porMes) },
      { titulo: 'Por área', barras: barras(g.porArea) },
      { titulo: 'Por categoría', barras: barras(g.porCategoria) },
    ];
  }

  protected estados(c: Compra): Barra[] {
    return c.porEstado.map((e) => ({
      nombre: e.estado,
      valor: e.cantidad,
      texto: `${e.cantidad} · ${c.moneda} ${e.total}`,
    }));
  }
}
