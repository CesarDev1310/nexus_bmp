import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Consulta } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Exportar } from '../../ui/exportar';
import { Mensajes } from '../../ui/mensajes';
import type { OpcionesGasto, Presupuesto, Presupuestos } from './modelos';

interface Evento {
  accion: 'creacion' | 'modificacion' | 'aprobacion' | 'reemplazo';
  monto: string;
  fecha: string;
  usuario: { nombre: string };
}

const ACCIONES: Record<Evento['accion'], string> = {
  creacion: 'Creado',
  modificacion: 'Modificado',
  aprobacion: 'Aprobado',
  reemplazo: 'Reemplazado',
};

const nuevo = () => ({ periodo: '', areaId: '', categoriaId: '', monto: '' });

/** Presupuestos por periodo, área y categoría, con su ejecución (HU-033). */
@Component({
  selector: 'app-presupuestos',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Exportar, Mensajes],
  template: `
    <p><a routerLink="/gastos">Volver a gastos</a></p>
    <h1 class="titulo mt-2">Presupuestos</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" (ngSubmit)="cargar()" role="search">
      <app-campo etiqueta="Periodo" ayuda="2026 o 2026-12.">
        <input class="campo" name="periodo" maxlength="7" [(ngModel)]="filtro.periodo" />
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
      <app-campo etiqueta="Estado">
        <select class="campo" name="estado" [(ngModel)]="filtro.estado">
          <option value="">Todos</option>
          <option value="Borrador">Borrador</option>
          <option value="Aprobado">Aprobado</option>
          <option value="Reemplazado">Reemplazado</option>
        </select>
      </app-campo>
      <div class="col-span-2 lg:col-span-4">
        <button type="submit" class="boton-secundario">Filtrar</button>
      </div>
    </form>

    @if (acceso.puede('gastos', 'exportar')) {
      <app-exportar
        class="mt-3"
        ruta="/presupuestos/exportar"
        nombre="presupuestos"
        [criterios]="aplicado"
      />
    }

    @if (datos(); as vista) {
      <ul class="mt-4 grid gap-3">
        @for (presupuesto of vista.elementos; track presupuesto.id) {
          <li class="tarjeta break-words">
            <p>
              <strong>{{ presupuesto.area.nombre }} · {{ presupuesto.categoria.nombre }}</strong>
              · {{ presupuesto.periodo }} · {{ presupuesto.estado }}
              @if (presupuesto.sobregiro) {
                <strong class="text-red-700">· Sobregiro</strong>
              }
            </p>
            <dl class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div>
                <dt class="text-sm text-slate-600">Presupuesto</dt>
                <dd class="tabular-nums">{{ vista.moneda }} {{ presupuesto.monto }}</dd>
              </div>
              <div>
                <dt class="text-sm text-slate-600">Ejecutado</dt>
                <dd class="tabular-nums">{{ vista.moneda }} {{ presupuesto.ejecutado }}</dd>
              </div>
              <div>
                <dt class="text-sm text-slate-600">Saldo</dt>
                <dd class="tabular-nums">{{ vista.moneda }} {{ presupuesto.saldo }}</dd>
              </div>
              <div>
                <dt class="text-sm text-slate-600">Ejecución</dt>
                <dd class="tabular-nums">
                  {{ presupuesto.porcentaje === null ? 'Sin dato' : presupuesto.porcentaje + ' %' }}
                </dd>
              </div>
            </dl>
            <p class="mt-1 text-sm text-slate-600">
              Preparado por {{ presupuesto.creadoPor.nombre }}
              @if (presupuesto.aprobadoPor) {
                · Aprobado por {{ presupuesto.aprobadoPor.nombre }}
              }
            </p>
            <div class="mt-2 flex flex-wrap items-end gap-2">
              @if (presupuesto.acciones.aprobar) {
                <button type="button" class="boton-primario" (click)="aprobar(presupuesto)">
                  Aprobar
                </button>
              }
              @if (presupuesto.acciones.editar) {
                <button
                  type="button"
                  class="boton-secundario"
                  (click)="cambiarMonto(presupuesto, 'editar')"
                >
                  Cambiar monto
                </button>
              }
              @if (presupuesto.acciones.reemplazar) {
                <button
                  type="button"
                  class="boton-secundario"
                  (click)="cambiarMonto(presupuesto, 'reemplazar')"
                >
                  Proponer nuevo monto
                </button>
              }
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-expanded]="abierto() === presupuesto.id"
                (click)="historial(presupuesto.id)"
              >
                Historial
              </button>
            </div>
            @if (abierto() === presupuesto.id) {
              <ul class="mt-2 border-l-2 border-slate-300 pl-3 text-sm">
                @for (evento of eventos(); track $index) {
                  <li class="py-1">
                    {{ acciones[evento.accion] }} · {{ vista.moneda }} {{ evento.monto }} ·
                    {{ evento.usuario.nombre }} · {{ evento.fecha | fecha }}
                  </li>
                }
              </ul>
            }
          </li>
        } @empty {
          <li class="tarjeta">No hay presupuestos con ese criterio.</li>
        }
      </ul>

      @if (vista.puedeGestionar) {
        <section class="tarjeta mt-4" aria-labelledby="t-nuevo">
          <h2 id="t-nuevo" class="text-lg font-semibold">Nuevo presupuesto</h2>
          <app-mensajes [envio]="alta" />
          <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="crear()" novalidate>
            <app-campo
              etiqueta="Periodo del presupuesto"
              ayuda="Un año (2026) o un mes (2026-12)."
              [obligatorio]="true"
              [error]="alta.errorDe('periodo')"
            >
              <input class="campo" name="periodoNuevo" maxlength="7" [(ngModel)]="ficha.periodo" />
            </app-campo>
            <app-campo
              [etiqueta]="'Monto en ' + vista.moneda"
              [obligatorio]="true"
              [error]="alta.errorDe('monto')"
            >
              <input
                class="campo"
                name="monto"
                inputmode="decimal"
                maxlength="20"
                [(ngModel)]="ficha.monto"
              />
            </app-campo>
            <app-campo
              etiqueta="Área del presupuesto"
              [obligatorio]="true"
              [error]="alta.errorDe('areaId')"
            >
              <select class="campo" name="areaNueva" [(ngModel)]="ficha.areaId">
                <option value="">Seleccione</option>
                @for (area of opciones()?.areas; track area.id) {
                  <option [value]="area.id">{{ area.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo
              etiqueta="Categoría del presupuesto"
              [obligatorio]="true"
              [error]="alta.errorDe('categoriaId')"
            >
              <select class="campo" name="categoriaNueva" [(ngModel)]="ficha.categoriaId">
                <option value="">Seleccione</option>
                @for (categoria of opciones()?.categorias; track categoria.id) {
                  <option [value]="categoria.id">{{ categoria.nombre }}</option>
                }
              </select>
            </app-campo>
            <div>
              <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
                Crear presupuesto
              </button>
            </div>
          </form>
        </section>

        <section class="tarjeta mt-4" aria-labelledby="t-umbrales">
          <h2 id="t-umbrales" class="text-lg font-semibold">Avisos de desviación</h2>
          <app-mensajes [envio]="ajuste" />
          <form class="mt-2 flex flex-wrap items-end gap-2" (ngSubmit)="guardarUmbrales()">
            <app-campo
              etiqueta="Porcentajes que avisan"
              ayuda="Separados por comas."
              [error]="ajuste.errorDe('umbrales')"
            >
              <input class="campo" name="umbrales" maxlength="60" [(ngModel)]="umbrales" />
            </app-campo>
            <button type="submit" class="boton-secundario" [disabled]="ajuste.ocupado()">
              Guardar porcentajes
            </button>
          </form>
        </section>
      }
    }
  `,
})
export class PaginaPresupuestos {
  protected readonly acceso = inject(AccesoService);
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly ajuste = new Envio();
  protected readonly datos = signal<Presupuestos | null>(null);
  protected readonly opciones = signal<OpcionesGasto | null>(null);
  protected readonly abierto = signal<string | null>(null);
  protected readonly eventos = signal<Evento[]>([]);
  protected readonly acciones = ACCIONES;
  protected filtro = { periodo: '', areaId: '', categoriaId: '', estado: '' };
  protected aplicado: Consulta = {};
  protected ficha = nuevo();
  protected umbrales = '';

  constructor() {
    void this.cargar();
    void this.api
      .get<OpcionesGasto>('/gastos/opciones')
      .then((o) => this.opciones.set(o))
      .catch(() => undefined);
  }

  protected async cargar(): Promise<void> {
    this.aplicado = Object.fromEntries(Object.entries(this.filtro).filter(([, v]) => !!v));
    await this.envio.ejecutar(() => this.leer());
  }

  private async leer(): Promise<void> {
    const datos = await this.api.get<Presupuestos>('/presupuestos', this.aplicado);
    this.datos.set(datos);
    this.umbrales = datos.umbrales.join(', ');
  }

  protected async crear(): Promise<void> {
    const hecho = await this.alta.ejecutar(
      () => this.api.post('/presupuestos', this.ficha),
      'Presupuesto creado. Falta la aprobación del Gerente general.',
    );
    if (!hecho) return;
    this.ficha = nuevo();
    await this.cargar();
  }

  protected async aprobar(p: Presupuesto): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Aprobar el presupuesto',
      texto: `${p.area.nombre} · ${p.categoria.nombre} · ${p.periodo}: ${p.monto}.`,
      accion: 'Aprobar presupuesto',
    });
    if (!confirmado) return;
    await this.actuar(
      () => this.api.post(`/presupuestos/${p.id}/aprobacion`, { version: p.version }),
      'Presupuesto aprobado.',
    );
  }

  protected async cambiarMonto(p: Presupuesto, como: 'editar' | 'reemplazar'): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: como === 'editar' ? 'Cambiar el monto' : 'Proponer un nuevo monto',
      texto:
        como === 'editar'
          ? `Monto actual: ${p.monto}.`
          : `El monto aprobado (${p.monto}) sigue vigente hasta que se apruebe el nuevo.`,
      accion: 'Guardar monto',
      motivo: { etiqueta: 'Monto nuevo', obligatorio: true },
    });
    if (!respuesta) return;
    const cuerpo = { version: p.version, monto: respuesta.motivo.trim() };
    await this.actuar(
      () =>
        como === 'editar'
          ? this.api.put(`/presupuestos/${p.id}`, cuerpo)
          : this.api.post(`/presupuestos/${p.id}/reemplazo`, cuerpo),
      'Monto guardado.',
    );
  }

  private async actuar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    await this.envio.ejecutar(async () => {
      await accion();
      await this.leer();
    }, mensaje);
  }

  protected async historial(id: string): Promise<void> {
    if (this.abierto() === id) {
      this.abierto.set(null);
      return;
    }
    await this.envio.ejecutar(async () => {
      this.eventos.set(await this.api.get<Evento[]>(`/presupuestos/${id}/historial`));
      this.abierto.set(id);
    });
  }

  protected async guardarUmbrales(): Promise<void> {
    const umbrales = this.umbrales
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean)
      .map(Number);
    const hecho = await this.ajuste.ejecutar(
      () => this.api.put('/presupuestos/umbrales', { umbrales }),
      'Porcentajes guardados.',
    );
    if (hecho) await this.cargar();
  }
}
