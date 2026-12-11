import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, guardarArchivo } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { ResumenIA } from '../../ui/resumen-ia';
import { RepositorioDocumentos } from '../documentos/repositorio';
import type { CompraDisponible, Orden, Proveedor } from './modelos';
import { totalDe, totalDeLinea } from './montos';
import { RecepcionesDeOrden } from './recepciones';

interface LineaPedida {
  lineaSolicitud: string;
  descripcion: string;
  unidad: string;
  /** Cuánto admite todavía, contando lo que esta orden ya tenía. */
  maximo: string;
  incluida: boolean;
  cantidad: string;
  precio: string;
  tasa: string;
}

/** Alta, detalle y acciones de una orden de compra (HU-025). */
@Component({
  selector: 'app-orden',
  imports: [
    FormsModule,
    RouterLink,
    FechaPipe,
    Campo,
    Mensajes,
    RepositorioDocumentos,
    RecepcionesDeOrden,
    ResumenIA,
  ],
  template: `
    <p><a routerLink="/ordenes-compra">Volver a órdenes de compra</a></p>
    <app-mensajes [envio]="envio" />

    @if (orden(); as actual) {
      <h1 class="titulo mt-2">{{ actual.codigo }}</h1>
      <app-resumen-ia tipo="orden" [objetoId]="actual.id" />
      <p class="mt-1 break-words">
        Estado: <strong data-testid="estado">{{ actual.estado }}</strong> · Proveedor:
        {{ actual.proveedor.nombre }} ({{ actual.proveedor.identificador }}) · Solicitud:
        <a [routerLink]="['/solicitudes', actual.solicitud.id]">{{ actual.solicitud.codigo }}</a>
        · Creada: {{ actual.fechaCreacion | fecha }} por {{ actual.creadoPor.nombre }}
        @if (actual.emitidaEn) {
          · Emitida: {{ actual.emitidaEn | fecha }}
        }
      </p>
      @if (actual.motivo) {
        <p class="mt-1 break-words">Motivo: {{ actual.motivo }}</p>
      }
      @if (puedeCrearTarea()) {
        <p class="mt-2">
          <a routerLink="/tareas" [queryParams]="{ entidadTipo: 'orden', entidadId: actual.id }">
            Crear una tarea sobre esta orden
          </a>
        </p>
      }

      <div class="mt-3 flex flex-wrap gap-2">
        @if (actual.acciones.emitir) {
          <button
            type="button"
            class="boton-primario"
            [disabled]="envio.ocupado()"
            (click)="emitir()"
          >
            Emitir orden
          </button>
        }
        @if (actual.acciones.editar && !editando()) {
          <button type="button" class="boton-secundario" (click)="editar()">Editar</button>
        }
        @if (puedeExportar()) {
          <button type="button" class="boton-secundario" (click)="descargarPdf()">
            Descargar PDF
          </button>
        }
        @if (actual.acciones.cerrar) {
          <button type="button" class="boton-secundario" (click)="cerrar()">
            Cerrar con saldo
          </button>
        }
        @if (actual.acciones.anular) {
          <button type="button" class="boton-peligro" (click)="anular()">Anular orden</button>
        }
      </div>

      @if (!editando()) {
        <section class="tarjeta mt-4" aria-labelledby="t-lineas">
          <h2 id="t-lineas" class="text-lg font-semibold">Líneas</h2>
          <div class="overflow-x-auto" tabindex="0">
            <table class="tabla mt-2">
              <thead>
                <tr>
                  <th>Descripción</th>
                  <th>Cantidad</th>
                  <th>Precio</th>
                  <th>Impuesto %</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                @for (linea of actual.lineas; track linea.numero) {
                  <tr>
                    <td>{{ linea.descripcion }}</td>
                    <td>{{ linea.cantidad }} {{ linea.unidad }}</td>
                    <td>{{ linea.precio }}</td>
                    <td>{{ linea.tasa }}</td>
                    <td>{{ linea.total }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="mt-2 font-semibold">
            Total: {{ actual.moneda }} {{ actual.total }}
            @if (actual.tipoCambio) {
              (tipo de cambio {{ actual.tipoCambio }})
            }
          </p>
          @if (actual.observaciones) {
            <p class="mt-1 whitespace-pre-wrap">{{ actual.observaciones }}</p>
          }
        </section>

        @if (actual.acciones.recibir || actual.recepciones?.length) {
          <app-recepciones-orden class="mt-4 block" [orden]="actual" (registrada)="recibida()" />
        }

        @if (veDocumentos()) {
          <section class="tarjeta mt-4" aria-labelledby="t-comprobantes">
            <h2 id="t-comprobantes" class="text-lg font-semibold">Comprobantes</h2>
            <app-repositorio-documentos entidadTipo="orden" [entidadId]="actual.id" />
          </section>
        }
      }
    } @else if (esNueva()) {
      <h1 class="titulo mt-2">Nueva orden de compra</h1>
    }

    @if (editando()) {
      <form class="mt-4" (ngSubmit)="guardar()" novalidate>
        <section class="tarjeta">
          <div class="grid gap-4 sm:grid-cols-2">
            @if (esNueva()) {
              <app-campo
                etiqueta="Solicitud de compra aprobada"
                [obligatorio]="true"
                [error]="guardado.errorDe('solicitudId')"
              >
                <select
                  class="campo"
                  name="solicitud"
                  [ngModel]="solicitudId"
                  (ngModelChange)="elegirSolicitud($event)"
                >
                  <option value="">Seleccione</option>
                  @for (compra of disponibles(); track compra.id) {
                    <option [value]="compra.id">{{ compra.codigo }} · {{ compra.asunto }}</option>
                  }
                </select>
              </app-campo>
            }
            <app-campo
              etiqueta="Proveedor"
              [obligatorio]="true"
              [error]="guardado.errorDe('proveedorId')"
            >
              <select class="campo" name="proveedor" [(ngModel)]="proveedorId">
                <option value="">Seleccione</option>
                @for (proveedor of proveedores(); track proveedor.id) {
                  <option [value]="proveedor.id">{{ proveedor.razonSocial }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="Moneda" [error]="guardado.errorDe('moneda')">
              <input class="campo uppercase" name="moneda" maxlength="3" [(ngModel)]="moneda" />
            </app-campo>
            @if (moneda.toUpperCase() !== monedaBase()) {
              <app-campo
                etiqueta="Tipo de cambio"
                [obligatorio]="true"
                [ayuda]="monedaBase() + ' por unidad.'"
                [error]="guardado.errorDe('tipoCambio')"
              >
                <input
                  class="campo"
                  name="tipoCambio"
                  inputmode="decimal"
                  maxlength="20"
                  [(ngModel)]="tipoCambio"
                />
              </app-campo>
            }
          </div>
        </section>

        @if (lineas.length > 0) {
          <section class="tarjeta mt-4">
            <h2 class="text-lg font-semibold">Líneas a ordenar</h2>
            @for (linea of lineas; track linea.lineaSolicitud; let i = $index) {
              <fieldset class="mt-3 rounded-md border border-slate-300 p-3">
                <legend class="px-1 font-medium break-words">{{ linea.descripcion }}</legend>
                <label class="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    class="size-6"
                    [name]="'incluida-' + i"
                    [(ngModel)]="linea.incluida"
                  />
                  Incluir ({{ linea.maximo }} {{ linea.unidad }} por ordenar)
                </label>
                @if (linea.incluida) {
                  <div class="mt-2 grid gap-3 sm:grid-cols-4">
                    <app-campo etiqueta="Cantidad">
                      <input
                        class="campo"
                        inputmode="decimal"
                        [name]="'cantidad-' + i"
                        [(ngModel)]="linea.cantidad"
                      />
                    </app-campo>
                    <app-campo etiqueta="Precio unitario">
                      <input
                        class="campo"
                        inputmode="decimal"
                        [name]="'precio-' + i"
                        [(ngModel)]="linea.precio"
                      />
                    </app-campo>
                    <app-campo etiqueta="Impuesto %">
                      <input
                        class="campo"
                        inputmode="decimal"
                        [name]="'tasa-' + i"
                        [(ngModel)]="linea.tasa"
                      />
                    </app-campo>
                    <p class="self-end py-2">Total: {{ totalLinea(linea) }}</p>
                  </div>
                }
              </fieldset>
            }
            @if (guardado.errorDe('lineas'); as mensaje) {
              <p class="mt-2 text-red-700">{{ mensaje }}</p>
            }
            <p class="mt-3 font-semibold">Total: {{ moneda.toUpperCase() }} {{ total() }}</p>
          </section>
        }

        <app-campo class="mt-4" etiqueta="Observaciones">
          <textarea
            class="campo"
            rows="3"
            maxlength="2000"
            name="observaciones"
            [(ngModel)]="observaciones"
          ></textarea>
        </app-campo>
        <app-mensajes [envio]="guardado" />
        <div class="mt-3 flex flex-wrap gap-2">
          <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
            Guardar borrador
          </button>
          @if (!esNueva()) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>
    }
  `,
})
export class OrdenDeCompra {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly orden = signal<Orden | null>(null);
  protected readonly esNueva = signal(false);
  protected readonly editando = signal(false);
  protected readonly disponibles = signal<CompraDisponible[]>([]);
  protected readonly proveedores = signal<Proveedor[]>([]);

  protected solicitudId = '';
  protected proveedorId = '';
  protected moneda = '';
  protected tipoCambio = '';
  protected observaciones = '';
  protected lineas: LineaPedida[] = [];
  private id = '';
  /** La misma clave para repetir un alta idéntica; otra si el contenido cambió. */
  private ultimaAlta = { contenido: '', clave: '' };

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed()).subscribe((p) => void this.abrir(p.get('id')));
  }

  protected monedaBase(): string {
    return this.acceso.empresa()?.moneda ?? '';
  }

  protected puedeExportar(): boolean {
    return this.acceso.puede('compras', 'exportar');
  }

  protected puedeCrearTarea(): boolean {
    return this.acceso.puede('tareas', 'crear');
  }

  protected veDocumentos(): boolean {
    return this.acceso.puede('documentos');
  }

  private async abrir(id: string | null): Promise<void> {
    this.envio.limpiar();
    this.guardado.limpiar();
    this.orden.set(null);
    this.esNueva.set(!id);
    this.editando.set(false);
    this.id = id ?? '';
    if (id) {
      await this.envio.ejecutar(() => this.cargar());
      return;
    }
    this.solicitudId = this.proveedorId = this.tipoCambio = this.observaciones = '';
    this.moneda = this.monedaBase();
    this.lineas = [];
    await this.envio.ejecutar(async () => {
      await this.cargarOpciones();
      this.editando.set(true);
      const pedida = this.ruta.snapshot.queryParamMap.get('solicitud');
      if (pedida) this.elegirSolicitud(pedida);
    });
  }

  private async cargar(): Promise<void> {
    this.orden.set(await this.api.get<Orden>(`/ordenes-compra/${this.id}`));
  }

  private async cargarOpciones(): Promise<void> {
    const [disponibles, proveedores] = await Promise.all([
      this.api.get<CompraDisponible[]>('/ordenes-compra/solicitudes-disponibles'),
      this.api.todos<Proveedor>('/proveedores', { activo: true }),
    ]);
    this.disponibles.set(disponibles);
    this.proveedores.set(proveedores);
  }

  protected elegirSolicitud(id: string): void {
    const compra = this.disponibles().find((c) => c.id === id);
    this.solicitudId = compra?.id ?? '';
    this.moneda = compra?.moneda ?? this.monedaBase();
    this.tipoCambio = compra?.tipoCambio ?? '';
    this.lineas = (compra?.lineas ?? [])
      .filter((l) => Number(l.pendiente) > 0)
      .map((l) => ({
        lineaSolicitud: l.id,
        descripcion: l.descripcion,
        unidad: l.unidad,
        maximo: l.pendiente,
        incluida: true,
        cantidad: l.pendiente,
        precio: l.precio,
        tasa: l.tasa,
      }));
  }

  /** Solo un borrador: se ofrece lo pendiente más lo que esta orden ya reserva. */
  protected async editar(): Promise<void> {
    const actual = this.orden();
    if (!actual) return;
    await this.envio.ejecutar(async () => {
      await this.cargarOpciones();
      const compra = this.disponibles().find((c) => c.id === actual.solicitud.id);
      const propias = new Map(actual.lineas.map((l) => [l.lineaSolicitud, l]));
      const delPedido = actual.lineas.map((l) => ({
        lineaSolicitud: l.lineaSolicitud,
        descripcion: l.descripcion,
        unidad: l.unidad,
        pendiente: '0',
        precio: l.precio,
        tasa: l.tasa,
      }));
      const otras = (compra?.lineas ?? [])
        .filter((l) => !propias.has(l.id))
        .filter((l) => Number(l.pendiente) > 0)
        .map((l) => ({ ...l, lineaSolicitud: l.id }));
      this.lineas = [...delPedido, ...otras].map((l) => {
        const propia = propias.get(l.lineaSolicitud);
        const libre = compra?.lineas.find((c) => c.id === l.lineaSolicitud)?.pendiente ?? '0';
        const maximo = (Number(libre) + Number(propia?.cantidad ?? 0)).toFixed(2);
        return {
          lineaSolicitud: l.lineaSolicitud,
          descripcion: l.descripcion,
          unidad: l.unidad,
          maximo,
          incluida: !!propia,
          cantidad: propia?.cantidad ?? maximo,
          precio: l.precio,
          tasa: l.tasa,
        };
      });
      this.solicitudId = actual.solicitud.id;
      this.proveedorId = actual.proveedor.id;
      this.moneda = actual.moneda;
      this.tipoCambio = actual.tipoCambio ?? '';
      this.observaciones = actual.observaciones;
      this.guardado.limpiar();
      this.editando.set(true);
    });
  }

  protected async recibida(): Promise<void> {
    await this.envio.ejecutar(() => this.cargar(), 'Recepción registrada.');
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.editando.set(false);
  }

  protected totalLinea(linea: LineaPedida): string {
    return totalDeLinea(linea.cantidad, linea.precio, linea.tasa) ?? '—';
  }

  protected total(): string {
    return totalDe(this.lineas.filter((l) => l.incluida));
  }

  protected async guardar(): Promise<void> {
    const moneda = this.moneda.trim().toUpperCase();
    const cuerpo = {
      proveedorId: this.proveedorId || undefined,
      moneda,
      ...(moneda !== this.monedaBase() && this.tipoCambio.trim()
        ? { tipoCambio: this.tipoCambio.trim() }
        : {}),
      observaciones: this.observaciones,
      lineas: this.lineas
        .filter((l) => l.incluida)
        .map(({ lineaSolicitud, cantidad, precio, tasa }) => ({
          lineaSolicitud,
          cantidad: cantidad.trim(),
          precio: precio.trim(),
          tasa: tasa.trim(),
        })),
    };
    const actual = this.orden();
    let creada = '';
    const hecho = await this.guardado.ejecutar(async () => {
      if (actual) {
        await this.api.put(`/ordenes-compra/${actual.id}`, { ...cuerpo, version: actual.version });
        return;
      }
      const alta = { ...cuerpo, solicitudId: this.solicitudId || undefined };
      const contenido = JSON.stringify(alta);
      if (this.ultimaAlta.contenido !== contenido) {
        this.ultimaAlta = { contenido, clave: crypto.randomUUID() };
      }
      ({ id: creada } = await this.api.post<{ id: string }>(
        '/ordenes-compra',
        alta,
        this.ultimaAlta.clave,
      ));
    });
    if (!hecho) return;
    if (!actual) {
      await this.router.navigate(['/ordenes-compra', creada]);
      return;
    }
    this.editando.set(false);
    await this.envio.ejecutar(() => this.cargar(), 'Orden guardada.');
  }

  protected async emitir(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Emitir la orden',
      texto: 'Una orden emitida ya no se edita: solo se anula.',
      accion: 'Emitir',
    });
    if (confirmado) await this.accion('emision', {}, 'Orden emitida.');
  }

  protected async anular(): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Anular la orden',
      accion: 'Anular',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (respuesta) await this.accion('anulacion', { motivo: respuesta.motivo }, 'Orden anulada.');
  }

  protected async cerrar(): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Cerrar con saldo pendiente',
      texto: 'Lo que falta por recibir dejará de esperarse.',
      accion: 'Cerrar',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (respuesta) await this.accion('cierre', { motivo: respuesta.motivo }, 'Orden cerrada.');
  }

  private async accion(nombre: string, extra: object, mensaje: string): Promise<void> {
    const actual = this.orden();
    if (!actual) return;
    const hecho = await this.envio.ejecutar(
      () =>
        this.api.post(`/ordenes-compra/${actual.id}/${nombre}`, {
          version: actual.version,
          ...extra,
        }),
      mensaje,
    );
    const fallo = this.envio.fallo();
    // Con un 409 se muestra el estado vigente junto al motivo.
    if (hecho || fallo?.estado === 409) {
      const aviso = this.envio.hecho();
      await this.envio.ejecutar(() => this.cargar(), aviso ?? undefined);
      if (fallo) this.envio.fallo.set(fallo);
    }
  }

  protected async descargarPdf(): Promise<void> {
    const actual = this.orden();
    if (!actual) return;
    await this.envio.ejecutar(async () => {
      const { contenido } = await this.api.archivo(`/ordenes-compra/${actual.id}/pdf`);
      guardarArchivo(contenido, `${actual.codigo}.pdf`);
    });
  }
}
