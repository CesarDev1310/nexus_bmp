import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../nucleo/acceso.service';
import { Api, type Consulta, type Pagina } from '../nucleo/api';
import {
  type EntradaAuditoria,
  nombreAccion,
  nombreEntidad,
  RESULTADOS,
} from '../nucleo/auditoria';
import { Envio } from '../nucleo/envio';
import { descargarExportacion } from '../nucleo/exportar';
import { Campo } from '../ui/campo';
import { EntradasAuditoria } from '../ui/entradas-auditoria';
import { Mensajes } from '../ui/mensajes';
import { Paginador } from '../ui/paginador';

interface Opciones {
  acciones: string[];
  entidades: string[];
  usuarios: { id: string; nombre: string }[];
}

const SIN_FILTROS = {
  desde: '',
  hasta: '',
  usuarioId: '',
  entidad: '',
  accion: '',
  resultado: '',
};

/** Consulta y exportación de la bitácora de la empresa (HU-047). */
@Component({
  selector: 'app-auditoria',
  imports: [FormsModule, Campo, Mensajes, Paginador, EntradasAuditoria],
  template: `
    <h1 class="titulo">Auditoría</h1>
    <p class="mt-1 text-sm text-slate-600">Cada consulta y exportación queda registrada.</p>
    <app-mensajes [envio]="envio" />

    <form class="tarjeta mt-4 grid gap-3 sm:grid-cols-3" role="search" (ngSubmit)="aplicar()">
      <app-campo etiqueta="Desde">
        <input class="campo" type="date" name="desde" [(ngModel)]="filtros.desde" />
      </app-campo>
      <app-campo etiqueta="Hasta">
        <input class="campo" type="date" name="hasta" [(ngModel)]="filtros.hasta" />
      </app-campo>
      <app-campo etiqueta="Usuario">
        <select class="campo" name="usuario" [(ngModel)]="filtros.usuarioId">
          <option value="">Todos</option>
          @for (persona of opciones().usuarios; track persona.id) {
            <option [value]="persona.id">{{ persona.nombre }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Entidad">
        <select class="campo" name="entidad" [(ngModel)]="filtros.entidad">
          <option value="">Todas</option>
          @for (valor of opciones().entidades; track valor) {
            <option [value]="valor">{{ entidad(valor) }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Acción">
        <select class="campo" name="accion" [(ngModel)]="filtros.accion">
          <option value="">Todas</option>
          @for (valor of opciones().acciones; track valor) {
            <option [value]="valor">{{ accion(valor) }}</option>
          }
        </select>
      </app-campo>
      <app-campo etiqueta="Resultado">
        <select class="campo" name="resultado" [(ngModel)]="filtros.resultado">
          <option value="">Todos</option>
          @for (valor of resultados; track valor[0]) {
            <option [value]="valor[0]">{{ valor[1] }}</option>
          }
        </select>
      </app-campo>
      <div class="flex flex-wrap gap-2 sm:col-span-3">
        <button type="submit" class="boton-primario">Filtrar</button>
        <button type="button" class="boton-secundario" (click)="limpiar()">Quitar filtros</button>
      </div>
    </form>

    @if (acceso.puede('auditoria', 'exportar')) {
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
        {{ datos.total }} {{ datos.total === 1 ? 'evento' : 'eventos' }}
      </p>
      @if (datos.total === 0) {
        <p class="tarjeta mt-2">No hay eventos con ese criterio.</p>
      } @else {
        <div class="tarjeta mt-2">
          <app-entradas-auditoria [entradas]="datos.elementos" />
        </div>
        <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
      }
    }
  `,
})
export class Auditoria {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly exportacion = new Envio();
  protected readonly generando = signal(false);
  protected readonly lista = signal<Pagina<EntradaAuditoria> | null>(null);
  protected readonly opciones = signal<Opciones>({ acciones: [], entidades: [], usuarios: [] });
  protected readonly resultados = Object.entries(RESULTADOS);
  protected readonly accion = nombreAccion;
  protected readonly entidad = nombreEntidad;
  protected filtros = { ...SIN_FILTROS };
  /** Lo que se está mostrando: es lo que se exporta. */
  private aplicados: Consulta = {};
  private destruida = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruida = true));
    void this.envio.ejecutar(async () => {
      this.opciones.set(await this.api.get<Opciones>('/auditoria/opciones'));
      await this.consultar(1);
    });
  }

  protected aplicar(): void {
    this.aplicados = Object.fromEntries(Object.entries(this.filtros).filter(([, v]) => !!v));
    void this.cargar(1);
  }

  protected limpiar(): void {
    this.filtros = { ...SIN_FILTROS };
    this.aplicar();
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(() => this.consultar(pagina));
  }

  private async consultar(pagina: number): Promise<void> {
    this.lista.set(
      await this.api.get<Pagina<EntradaAuditoria>>('/auditoria', { ...this.aplicados, pagina }),
    );
  }

  protected async exportar(formato: 'csv' | 'xlsx'): Promise<void> {
    await this.exportacion.ejecutar(() =>
      descargarExportacion(this.api, {
        ruta: '/auditoria/exportar',
        cuerpo: { ...this.aplicados, formato },
        nombre: `auditoria.${formato}`,
        generando: (enCurso) => this.generando.set(enCurso),
        cancelada: () => this.destruida,
      }),
    );
  }
}
