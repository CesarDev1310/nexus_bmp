import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta, guardarArchivo } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { type Barra, Barras } from '../../ui/barras';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

interface Serie {
  clave: string;
  titulo: string;
  valores: (number | null)[];
  textos: string[];
}

interface Tendencias {
  desde: string;
  hasta: string;
  periodos: { clave: string; etiqueta: string }[];
  series: Serie[];
  areas: { id: string; nombre: string }[];
}

/** Evolución mensual o trimestral, con su PDF (HU-066). */
@Component({
  selector: 'app-tendencias',
  imports: [FormsModule, Barras, Campo, Mensajes],
  template: `
    <h1 class="titulo">Tendencias</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" (ngSubmit)="cargar()" role="search">
      <app-campo etiqueta="Desde" ayuda="Hasta 24 meses" [error]="envio.errorDe('desde')">
        <input class="campo" type="month" name="desde" [(ngModel)]="filtro.desde" />
      </app-campo>
      <app-campo etiqueta="Hasta" [error]="envio.errorDe('hasta')">
        <input class="campo" type="month" name="hasta" [(ngModel)]="filtro.hasta" />
      </app-campo>
      <app-campo etiqueta="Agrupar por">
        <select class="campo" name="agrupacion" [(ngModel)]="filtro.agrupacion">
          <option value="mes">Mes</option>
          <option value="trimestre">Trimestre</option>
        </select>
      </app-campo>
      <app-campo etiqueta="Área">
        <select class="campo" name="areaId" [(ngModel)]="filtro.areaId">
          <option value="">Todas</option>
          @for (area of datos()?.areas; track area.id) {
            <option [value]="area.id">{{ area.nombre }}</option>
          }
        </select>
      </app-campo>
      <div class="col-span-2 flex flex-wrap gap-2 lg:col-span-4">
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">Consultar</button>
        @if (acceso.puede('reportes', 'exportar')) {
          <button
            type="button"
            class="boton-secundario"
            [disabled]="envio.ocupado() || !datos()"
            (click)="descargar()"
          >
            Descargar PDF
          </button>
        }
      </div>
    </form>

    @if (datos(); as actual) {
      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        @for (serie of actual.series; track serie.clave) {
          <section class="tarjeta min-w-0" [attr.aria-label]="serie.titulo">
            <h2 class="font-medium">{{ serie.titulo }}</h2>
            <app-barras [barras]="barras(actual, serie)" />
          </section>
        } @empty {
          <p>No hay series disponibles para sus permisos.</p>
        }
      </div>
    }
  `,
})
export class PaginaTendencias {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly datos = signal<Tendencias | null>(null);
  protected filtro = { desde: '', hasta: '', agrupacion: 'mes', areaId: '' };
  /** El PDF sale con lo que se ve, no con lo que se esté escribiendo. */
  private aplicado: Consulta = {};

  constructor() {
    void this.cargar();
  }

  protected barras(datos: Tendencias, serie: Serie): Barra[] {
    return datos.periodos.map((periodo, i) => ({
      nombre: periodo.etiqueta,
      valor: serie.valores[i] ?? 0,
      texto: serie.textos[i],
    }));
  }

  protected async cargar(): Promise<void> {
    const consulta = Object.fromEntries(
      Object.entries(this.filtro).filter(([, v]) => !!v),
    ) as Record<string, string>;
    await this.envio.ejecutar(async () => {
      const datos = await this.api.get<Tendencias>('/reportes/tendencias', consulta);
      this.datos.set(datos);
      this.aplicado = consulta;
      this.filtro.desde = datos.desde;
      this.filtro.hasta = datos.hasta;
    });
  }

  protected async descargar(): Promise<void> {
    const consulta = new URLSearchParams(this.aplicado as Record<string, string>).toString();
    await this.envio.ejecutar(async () => {
      const { contenido } = await this.api.archivo(`/reportes/tendencias/pdf?${consulta}`);
      guardarArchivo(contenido, 'tendencias.pdf');
    });
  }
}
