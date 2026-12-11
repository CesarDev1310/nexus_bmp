import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService, type Operacion } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import type { CentroCosto } from './modelos';

interface Edicion {
  id: string | null;
  codigo: string;
  nombre: string;
  areaId: string;
  activo: boolean;
  version: number;
}

const nuevo = (): Edicion => ({
  id: null,
  codigo: '',
  nombre: '',
  areaId: '',
  activo: true,
  version: 1,
});

/** Centros de costo (HU-061). */
@Component({
  selector: 'app-centros-costo',
  imports: [FormsModule, Campo, Mensajes],
  template: `
    <h1 class="titulo">Centros de costo</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (centro of centros(); track centro.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="min-w-0 break-words">
            <strong>{{ centro.codigo }}</strong> · {{ centro.nombre }} · {{ centro.area }}
            @if (!centro.activo) {
              · Inactivo
            }
          </span>
          <span class="flex gap-2">
            @if (puede('editar')) {
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Editar ' + centro.codigo"
                (click)="editar(centro)"
              >
                Editar
              </button>
            }
            @if (puede('eliminar')) {
              <button
                type="button"
                class="boton-peligro"
                [attr.aria-label]="'Eliminar ' + centro.codigo"
                (click)="eliminar(centro)"
              >
                Eliminar
              </button>
            }
          </span>
        </li>
      } @empty {
        <li class="py-2">Todavía no hay centros de costo.</li>
      }
    </ul>

    @if (puede(edicion.id ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-centro">
        <h2 id="t-centro" class="text-lg font-semibold">
          {{ edicion.id ? 'Editar centro de costo' : 'Nuevo centro de costo' }}
        </h2>
        <app-mensajes [envio]="guardado" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Código" [obligatorio]="true" [error]="guardado.errorDe('codigo')">
            <input class="campo" name="codigo" maxlength="20" [(ngModel)]="edicion.codigo" />
          </app-campo>
          <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="edicion.nombre" />
          </app-campo>
          <app-campo etiqueta="Área" [obligatorio]="true" [error]="guardado.errorDe('areaId')">
            <select class="campo" name="area" [(ngModel)]="edicion.areaId">
              <option value="">Seleccione</option>
              @for (area of areas(); track area.id) {
                <option [value]="area.id">{{ area.nombre }}</option>
              }
            </select>
          </app-campo>
          <label class="flex min-h-11 items-center gap-2 self-end">
            <input type="checkbox" class="size-6" name="activo" [(ngModel)]="edicion.activo" />
            Activo
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
              Guardar
            </button>
            @if (edicion.id) {
              <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
            }
          </div>
        </form>
      </section>
    }
  `,
})
export class CentrosDeCosto {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly centros = signal<CentroCosto[]>([]);
  protected readonly areas = signal<{ id: string; nombre: string }[]>([]);
  protected edicion = nuevo();

  constructor() {
    void this.envio.ejecutar(async () => {
      await this.cargar();
      if (this.puede('crear') || this.puede('editar')) {
        const areas =
          await this.api.get<{ id: string; nombre: string; activa: boolean }[]>('/areas');
        this.areas.set(areas.filter((a) => a.activa));
      }
    });
  }

  /** El Administrador, o quien gestiona gastos en toda la empresa. */
  protected puede(operacion: Operacion): boolean {
    return (
      this.acceso.puede('configuracion', operacion) ||
      this.acceso.acceso()?.permisos[`gastos.${operacion}`] === 'empresa'
    );
  }

  private async cargar(): Promise<void> {
    this.centros.set(await this.api.get<CentroCosto[]>('/centros-costo'));
  }

  protected editar({ id, codigo, nombre, areaId, activo, version }: CentroCosto): void {
    this.guardado.limpiar();
    this.edicion = { id, codigo, nombre, areaId, activo, version };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nuevo();
  }

  protected async guardar(): Promise<void> {
    const { id, version, codigo, nombre, areaId, activo } = this.edicion;
    const datos = { codigo, nombre, areaId, activo };
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/centros-costo/${id}`, { ...datos, version });
      else await this.api.post('/centros-costo', datos);
      this.edicion = nuevo();
      await this.cargar();
    }, 'Centro de costo guardado.');
  }

  protected async eliminar(centro: CentroCosto): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${centro.codigo}`,
      texto: 'Solo se eliminan los que no tienen movimientos.',
      accion: 'Eliminar',
    });
    if (!confirmado) return;
    await this.envio.ejecutar(async () => {
      await this.api.delete(`/centros-costo/${centro.id}`);
      await this.cargar();
    }, 'Centro de costo eliminado.');
  }
}
