import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { RepositorioDocumentos } from '../documentos/repositorio';
import { dia } from '../gastos/modelos';
import type { Comparacion, Cotizacion, Proveedor } from './modelos';

interface Solicitud {
  id: string;
  codigo: string;
  asunto: string;
}

const respuestaVacia = (moneda: string) => ({
  precio: '',
  moneda,
  tipoCambio: '',
  plazoDias: null as number | null,
  condiciones: '',
  vigenteHasta: '',
});

/** Cotizaciones de una compra aprobada y su comparación (HU-026). */
@Component({
  selector: 'app-cotizaciones',
  imports: [FormsModule, RouterLink, Campo, Mensajes, RepositorioDocumentos],
  template: `
    <h1 class="titulo">Cotizaciones</h1>
    <app-mensajes [envio]="envio" />

    <app-campo class="mt-3" etiqueta="Solicitud de compra aprobada">
      <select
        class="campo"
        name="solicitud"
        [ngModel]="solicitudId"
        (ngModelChange)="elegirSolicitud($event)"
      >
        <option value="">Seleccione</option>
        @for (solicitud of solicitudes(); track solicitud.id) {
          <option [value]="solicitud.id">{{ solicitud.codigo }} · {{ solicitud.asunto }}</option>
        }
      </select>
    </app-campo>

    @if (comparacion(); as datos) {
      <p class="mt-2">
        <a [routerLink]="['/solicitudes', datos.solicitud.id]">
          Ver la solicitud {{ datos.solicitud.codigo }}
        </a>
      </p>
      @if (!datos.comparable) {
        <p class="mt-2 text-slate-600">La comparación empieza con dos cotizaciones respondidas.</p>
      }

      @if (datos.puedeSolicitar) {
        <form class="tarjeta mt-3 flex flex-wrap items-end gap-3" (ngSubmit)="solicitar()">
          <app-campo etiqueta="Pedir cotización a" [error]="alta.errorDe('proveedorId')">
            <select class="campo" name="proveedorId" [(ngModel)]="proveedorId">
              <option value="">Seleccione un proveedor</option>
              @for (proveedor of proveedores(); track proveedor.id) {
                <option [value]="proveedor.id">{{ proveedor.razonSocial }}</option>
              }
            </select>
          </app-campo>
          <button type="submit" class="boton-primario" [disabled]="alta.ocupado() || !proveedorId">
            Registrar pedido
          </button>
          <app-mensajes class="w-full" [envio]="alta" />
        </form>
      }

      <ul class="mt-3 space-y-3">
        @for (cotizacion of datos.cotizaciones; track cotizacion.id) {
          <li class="tarjeta break-words">
            <h2 class="text-lg font-semibold">{{ cotizacion.proveedor.nombre }}</h2>
            <p>
              <strong data-testid="estado">{{ cotizacion.estado }}</strong>
              @if (cotizacion.vencida) {
                · <span class="font-medium text-red-800">⚠ Vencida</span>
              }
              · {{ cotizacion.adjuntos }} adjunto(s)
            </p>
            @if (cotizacion.precio) {
              <dl class="mt-2 grid gap-2 sm:grid-cols-3">
                <div>
                  <dt class="text-sm text-slate-600">Precio</dt>
                  <dd>
                    {{ cotizacion.moneda }} {{ cotizacion.precio }}
                    @if (cotizacion.moneda !== datos.monedaBase) {
                      <span class="block text-sm text-slate-600">
                        {{ datos.monedaBase }} {{ cotizacion.precioBase }}
                      </span>
                    }
                    @if (cotizacion.menorPrecio) {
                      <span class="block font-medium text-emerald-800">★ Menor precio</span>
                    }
                  </dd>
                </div>
                <div>
                  <dt class="text-sm text-slate-600">Plazo de entrega</dt>
                  <dd>
                    {{ cotizacion.plazoDias }} día(s)
                    @if (cotizacion.menorPlazo) {
                      <span class="block font-medium text-emerald-800">★ Menor plazo</span>
                    }
                  </dd>
                </div>
                <div>
                  <dt class="text-sm text-slate-600">Vigente hasta</dt>
                  <dd>{{ diaDe(cotizacion.vigenteHasta) }}</dd>
                </div>
              </dl>
              <p class="mt-2 whitespace-pre-wrap">{{ cotizacion.condiciones }}</p>
            }
            @if (cotizacion.justificacion) {
              <p class="mt-1">Justificación de la elección: {{ cotizacion.justificacion }}</p>
            }

            <div class="mt-3 flex flex-wrap gap-2">
              @if (cotizacion.acciones.registrar) {
                <button type="button" class="boton-secundario" (click)="responder(cotizacion)">
                  {{ cotizacion.precio ? 'Corregir respuesta' : 'Registrar respuesta' }}
                </button>
              }
              @if (cotizacion.acciones.elegir) {
                <button type="button" class="boton-primario" (click)="elegir(cotizacion)">
                  Elegir
                </button>
              }
              @if (veDocumentos()) {
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-expanded]="conAdjuntos() === cotizacion.id"
                  (click)="alternarAdjuntos(cotizacion.id)"
                >
                  Adjuntos
                </button>
              }
            </div>

            @if (editando() === cotizacion.id) {
              <form class="mt-3" (ngSubmit)="guardar(cotizacion)" novalidate>
                <div class="grid gap-3 sm:grid-cols-3">
                  <app-campo
                    etiqueta="Precio total"
                    [obligatorio]="true"
                    [error]="respuestaEnvio.errorDe('precio')"
                  >
                    <input
                      class="campo"
                      name="precio"
                      inputmode="decimal"
                      [(ngModel)]="respuesta.precio"
                    />
                  </app-campo>
                  <app-campo etiqueta="Moneda" [error]="respuestaEnvio.errorDe('moneda')">
                    <input
                      class="campo uppercase"
                      name="moneda"
                      maxlength="3"
                      [(ngModel)]="respuesta.moneda"
                    />
                  </app-campo>
                  @if (respuesta.moneda.toUpperCase() !== datos.monedaBase) {
                    <app-campo
                      etiqueta="Tipo de cambio"
                      [obligatorio]="true"
                      [error]="respuestaEnvio.errorDe('tipoCambio')"
                    >
                      <input
                        class="campo"
                        name="tipoCambio"
                        inputmode="decimal"
                        [(ngModel)]="respuesta.tipoCambio"
                      />
                    </app-campo>
                  }
                  <app-campo
                    etiqueta="Plazo en días"
                    [obligatorio]="true"
                    [error]="respuestaEnvio.errorDe('plazoDias')"
                  >
                    <input
                      class="campo"
                      type="number"
                      min="0"
                      name="plazoDias"
                      [(ngModel)]="respuesta.plazoDias"
                    />
                  </app-campo>
                  <app-campo
                    etiqueta="Vigente hasta"
                    [obligatorio]="true"
                    [error]="respuestaEnvio.errorDe('vigenteHasta')"
                  >
                    <input
                      class="campo"
                      type="date"
                      name="vigenteHasta"
                      [(ngModel)]="respuesta.vigenteHasta"
                    />
                  </app-campo>
                </div>
                <app-campo
                  class="mt-3"
                  etiqueta="Condiciones"
                  [obligatorio]="true"
                  [error]="respuestaEnvio.errorDe('condiciones')"
                >
                  <textarea
                    class="campo"
                    rows="2"
                    maxlength="2000"
                    name="condiciones"
                    [(ngModel)]="respuesta.condiciones"
                  ></textarea>
                </app-campo>
                <app-mensajes [envio]="respuestaEnvio" />
                <div class="mt-3 flex flex-wrap gap-2">
                  <button
                    type="submit"
                    class="boton-primario"
                    [disabled]="respuestaEnvio.ocupado()"
                  >
                    Guardar respuesta
                  </button>
                  <button type="button" class="boton-secundario" (click)="editando.set('')">
                    Cancelar
                  </button>
                </div>
              </form>
            }

            @if (conAdjuntos() === cotizacion.id) {
              <app-repositorio-documentos
                class="mt-3"
                entidadTipo="cotizacion"
                [entidadId]="cotizacion.id"
                (cambio)="refrescar()"
              />
            }
          </li>
        } @empty {
          <li>Todavía no se ha pedido ninguna cotización.</li>
        }
      </ul>
    }
  `,
})
export class Cotizaciones {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly respuestaEnvio = new Envio();
  protected readonly solicitudes = signal<Solicitud[]>([]);
  protected readonly proveedores = signal<Proveedor[]>([]);
  protected readonly comparacion = signal<Comparacion | null>(null);
  protected readonly editando = signal('');
  protected readonly conAdjuntos = signal('');
  protected readonly diaDe = dia;
  protected solicitudId = '';
  protected proveedorId = '';
  protected respuesta = respuestaVacia('');

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((parametros) => void this.abrir(parametros.get('solicitud') ?? ''));
  }

  protected veDocumentos(): boolean {
    return this.acceso.puede('documentos');
  }

  private async abrir(solicitudId: string): Promise<void> {
    this.solicitudId = solicitudId;
    this.comparacion.set(null);
    this.editando.set('');
    this.conAdjuntos.set('');
    this.alta.limpiar();
    await this.envio.ejecutar(async () => {
      if (this.solicitudes().length === 0) {
        this.solicitudes.set(await this.api.get<Solicitud[]>('/cotizaciones/solicitudes'));
      }
      if (!solicitudId) return;
      await this.cargar();
      if (this.comparacion()?.puedeSolicitar && this.proveedores().length === 0) {
        this.proveedores.set(await this.api.todos<Proveedor>('/proveedores', { activo: true }));
      }
    });
  }

  private async cargar(): Promise<void> {
    this.comparacion.set(
      await this.api.get<Comparacion>('/cotizaciones', { solicitudId: this.solicitudId }),
    );
  }

  protected async refrescar(): Promise<void> {
    await this.envio.ejecutar(() => this.cargar());
  }

  protected async elegirSolicitud(id: string): Promise<void> {
    await this.router.navigate([], { queryParams: { solicitud: id || null } });
  }

  protected async solicitar(): Promise<void> {
    await this.alta.ejecutar(async () => {
      await this.api.post('/cotizaciones', {
        solicitudId: this.solicitudId,
        proveedorId: this.proveedorId,
      });
      this.proveedorId = '';
      await this.cargar();
    }, 'Pedido de cotización registrado.');
  }

  protected responder(cotizacion: Cotizacion): void {
    this.respuestaEnvio.limpiar();
    const base = this.comparacion()?.monedaBase ?? '';
    this.respuesta = {
      precio: cotizacion.precio ?? '',
      moneda: cotizacion.moneda ?? base,
      tipoCambio: cotizacion.tipoCambio ?? '',
      plazoDias: cotizacion.plazoDias,
      condiciones: cotizacion.condiciones,
      vigenteHasta: cotizacion.vigenteHasta ?? '',
    };
    this.editando.set(cotizacion.id);
  }

  protected async guardar(cotizacion: Cotizacion): Promise<void> {
    const { tipoCambio, ...datos } = this.respuesta;
    const moneda = datos.moneda.trim().toUpperCase();
    const hecho = await this.respuestaEnvio.ejecutar(() =>
      this.api.put(`/cotizaciones/${cotizacion.id}`, {
        ...datos,
        moneda,
        precio: datos.precio.trim(),
        ...(moneda !== this.comparacion()?.monedaBase ? { tipoCambio: tipoCambio.trim() } : {}),
        version: cotizacion.version,
      }),
    );
    if (!hecho) return;
    this.editando.set('');
    await this.envio.ejecutar(() => this.cargar(), 'Respuesta registrada.');
  }

  protected alternarAdjuntos(id: string): void {
    this.conAdjuntos.set(this.conAdjuntos() === id ? '' : id);
  }

  protected async elegir(cotizacion: Cotizacion): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Elegir la cotización de ${cotizacion.proveedor.nombre}`,
      texto: cotizacion.exigeJustificacion
        ? 'Hay una más barata: explique por qué elige esta.'
        : 'Reemplaza a la elegida antes, si la había.',
      accion: 'Elegir',
      ...(cotizacion.exigeJustificacion
        ? { motivo: { etiqueta: 'Justificación', obligatorio: true } }
        : {}),
    });
    if (!confirmado) return;
    const hecho = await this.envio.ejecutar(() =>
      this.api.post(`/cotizaciones/${cotizacion.id}/eleccion`, {
        version: cotizacion.version,
        justificacion: confirmado.motivo?.slice(0, 2000),
      }),
    );
    const fallo = this.envio.fallo();
    await this.envio.ejecutar(() => this.cargar(), hecho ? 'Cotización elegida.' : undefined);
    if (fallo) this.envio.fallo.set(fallo);
  }
}
