import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, falloDe } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { type CentroCosto, CLASES } from '../compras/modelos';
import type { DetalleGasto } from '../gastos/modelos';
import { GastosDeRendicion } from '../gastos/rendicion';
import { ResumenGasto } from '../gastos/resumen';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { ResumenIA } from '../../ui/resumen-ia';
import { Adjuntos } from './adjuntos';
import { Autoguardado } from './autoguardado';
import { CamposSolicitud } from './campos';
import { Historial } from './historial';
import type { Referencia, Solicitud } from './modelos';
import { aEdicion, aValores, type Edicion, mostrar } from './valores';

type Decision = 'aprobar' | 'rechazar' | 'observar';

const DECISION: Record<Decision, string> = {
  aprobar: 'Aprobar',
  rechazar: 'Rechazar',
  observar: 'Observar',
};

const ESPERA_ANALISIS_MS = 5000;

/** Detalle, edición y decisiones de una solicitud (HU-018, HU-020, HU-021, HU-055 a HU-058). */
@Component({
  selector: 'app-solicitud',
  imports: [
    FormsModule,
    RouterLink,
    FechaPipe,
    Campo,
    Mensajes,
    Adjuntos,
    CamposSolicitud,
    Historial,
    ResumenGasto,
    GastosDeRendicion,
    ResumenIA,
  ],
  template: `
    <p><a routerLink="/solicitudes">Volver a solicitudes</a></p>
    <app-mensajes [envio]="envio" />

    @if (inaccesible()) {
      <p role="alert" class="tarjeta mt-3">
        No se encontró la solicitud, o ya no tiene acceso a ella.
      </p>
    }

    @if (solicitud(); as actual) {
      <h1 class="titulo mt-2">{{ actual.codigo ?? 'Borrador' }} · {{ actual.tipo.nombre }}</h1>
      <app-resumen-ia tipo="solicitud" [objetoId]="actual.id" />
      <p class="mt-1 break-words">
        Estado: <strong data-testid="estado">{{ actual.estado }}</strong> · Solicitante:
        {{ actual.solicitante.nombre }}
        @if (actual.area) {
          · Área: {{ actual.area.nombre }}
        }
        · Creada: {{ actual.fechaCreacion | fecha }}
      </p>
      @if (actual.etapa; as etapa) {
        <p class="mt-1 break-words">
          Etapa {{ etapa.numero }} de {{ etapa.total }} ·
          @if (etapa.sinAprobador) {
            <strong class="text-red-700">Sin aprobador</strong>
          } @else {
            Pendiente de: {{ nombres(etapa.aprobadores) }}
            @for (d of etapa.delegaciones; track d.delegado.id) {
              <span>({{ d.delegado.nombre }}, en nombre de {{ d.titular.nombre }})</span>
            }
          }
          @if (etapa.venceEn) {
            · Vence: {{ etapa.venceEn | fecha }}
          }
          @if (etapa.vencida) {
            <strong class="text-red-700">· Vencida</strong>
          }
        </p>
      }
      @if (actual.soloLectura) {
        <p class="mt-2 rounded-md border border-slate-300 bg-white p-3">
          Ve esta solicitud tal como estaba cuando la decidió.
        </p>
      }

      @if (gasto(); as datosGasto) {
        <app-resumen-gasto [gasto]="datosGasto" (cambio)="recargar()" />
      }

      @if (actual.acciones.editar) {
        <section class="tarjeta mt-4" aria-labelledby="t-datos">
          <h2 id="t-datos" class="text-lg font-semibold">Datos</h2>
          <form class="mt-3 space-y-4" (ngSubmit)="guardar()" novalidate>
            <app-campo
              etiqueta="Asunto"
              [obligatorio]="true"
              [error]="edicionEnvio.errorDe('asunto')"
            >
              <input
                class="campo"
                name="asunto"
                maxlength="150"
                [(ngModel)]="asunto"
                (ngModelChange)="autoguardado.marcar()"
              />
            </app-campo>
            <app-campos-solicitud
              [campos]="actual.formulario.campos"
              [valores]="valores"
              [monedaBase]="monedaBase()"
              [error]="edicionEnvio.fallo()"
              [solicitudId]="actual.id"
              (cambio)="autoguardado.marcar()"
            />
          </form>
          <p class="mt-2 text-sm text-slate-600" role="status">{{ estadoGuardado() }}</p>
        </section>
      } @else {
        <section class="tarjeta mt-4" aria-labelledby="t-datos">
          <h2 id="t-datos" class="text-lg font-semibold">Datos</h2>
          <dl class="mt-3 grid gap-3 break-words sm:grid-cols-2">
            <div class="sm:col-span-2">
              <dt class="text-sm text-slate-600">Asunto</dt>
              <dd>{{ actual.asunto }}</dd>
            </div>
            @for (campo of actual.formulario.campos; track campo.id) {
              <div
                class="min-w-0"
                [class.sm:col-span-2]="campo.tipo === 'lineas' || campo.tipo === 'gastos'"
              >
                <dt class="text-sm text-slate-600">{{ campo.etiqueta }}</dt>
                @switch (campo.tipo) {
                  @case ('lineas') {
                    <dd class="overflow-x-auto" tabindex="0">
                      <table class="tabla">
                        <thead>
                          <tr>
                            <th>Descripción</th>
                            <th>Clase</th>
                            <th>Cantidad</th>
                            <th>Precio</th>
                            <th>Impuesto %</th>
                            <th>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (linea of lineasDe(actual.valores[campo.id]); track $index) {
                            <tr>
                              <td>{{ linea.descripcion }}</td>
                              <td>{{ clases[linea.clase] }}</td>
                              <td>{{ linea.cantidad }} {{ linea.unidad }}</td>
                              <td>{{ linea.precio }}</td>
                              <td>{{ linea.tasa }}</td>
                              <td>{{ linea.total }}</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </dd>
                  }
                  @case ('gastos') {
                    <dd>
                      <app-gastos-de-rendicion
                        [rendicionId]="actual.id"
                        [version]="actual.version"
                      />
                    </dd>
                  }
                  @case ('centro_costo') {
                    <dd>{{ nombreCentro(actual.valores[campo.id]) }}</dd>
                  }
                  @case ('categoria_gasto') {
                    <dd>{{ gasto()?.categoria?.nombre ?? '—' }}</dd>
                  }
                  @case ('area') {
                    <dd>{{ gasto()?.area?.nombre ?? '—' }}</dd>
                  }
                  @default {
                    <dd class="whitespace-pre-wrap">
                      {{ texto(campo, actual.valores[campo.id]) }}
                    </dd>
                  }
                }
              </div>
            }
          </dl>
          @if (actual.codigo && acceso.puede('tareas', 'crear')) {
            <p class="mt-3">
              <a
                routerLink="/tareas"
                [queryParams]="{ entidadTipo: 'solicitud', entidadId: actual.id }"
              >
                Crear una tarea sobre esta solicitud
              </a>
            </p>
          }
          @if (puedeOrdenar(actual)) {
            <p class="mt-3">
              <a
                class="boton-primario"
                routerLink="/ordenes-compra/nueva"
                [queryParams]="{ solicitud: actual.id }"
              >
                Crear orden de compra
              </a>
            </p>
          }
        </section>
      }

      <section class="tarjeta mt-4" aria-labelledby="t-adjuntos">
        <app-adjuntos [solicitud]="actual" [administra]="administra()" (cambio)="recargar(true)" />
      </section>

      @if (actual.acciones.editar) {
        <section class="mt-4">
          <app-mensajes [envio]="edicionEnvio" />
          @if (actual.acciones.reenviar) {
            <app-campo
              etiqueta="Respuesta a la observación"
              ayuda="Si no cambia datos ni adjuntos, es obligatoria."
              [error]="edicionEnvio.errorDe('respuesta')"
            >
              <textarea
                class="campo"
                rows="3"
                maxlength="2000"
                name="respuesta"
                [(ngModel)]="respuesta"
              ></textarea>
            </app-campo>
          }
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              class="boton-secundario"
              [disabled]="edicionEnvio.ocupado()"
              (click)="guardar()"
            >
              Guardar
            </button>
            @if (actual.acciones.enviar || actual.acciones.reenviar) {
              <button
                type="button"
                class="boton-primario"
                [disabled]="edicionEnvio.ocupado()"
                (click)="enviar()"
              >
                {{ actual.acciones.reenviar ? 'Reenviar' : 'Enviar' }}
              </button>
            }
            @if (actual.acciones.cancelar) {
              <button type="button" class="boton-peligro" (click)="cancelar()">
                Cancelar solicitud
              </button>
            }
          </div>
        </section>
      }

      @if (actual.acciones.decidir) {
        <section class="tarjeta mt-4" aria-labelledby="t-decision">
          <h2 id="t-decision" class="text-lg font-semibold">Su decisión</h2>
          <app-mensajes [envio]="decision" />
          <app-campo
            class="mt-2"
            etiqueta="Comentario"
            ayuda="Obligatorio (10 a 2000 caracteres) para rechazar u observar."
            [error]="decision.errorDe('comentario')"
          >
            <textarea
              class="campo"
              rows="3"
              maxlength="2000"
              name="comentario"
              [(ngModel)]="comentario"
            ></textarea>
          </app-campo>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              class="boton-primario"
              [disabled]="decision.ocupado()"
              (click)="decidir('aprobar')"
            >
              Aprobar
            </button>
            <button
              type="button"
              class="boton-secundario"
              [disabled]="decision.ocupado()"
              (click)="decidir('observar')"
            >
              Observar
            </button>
            <button
              type="button"
              class="boton-peligro"
              [disabled]="decision.ocupado()"
              (click)="decidir('rechazar')"
            >
              Rechazar
            </button>
          </div>
        </section>
      }

      @if (actual.acciones.modificarCerrada) {
        <section class="tarjeta mt-4" aria-labelledby="t-cerrada">
          <h2 id="t-cerrada" class="text-lg font-semibold">Cambios posteriores al cierre</h2>
          <app-mensajes [envio]="posterior" />
          @if (!modificando()) {
            <button type="button" class="boton-secundario mt-2" (click)="empezarCambio()">
              Modificar solicitud cerrada
            </button>
          } @else {
            <p class="mt-1 text-sm text-slate-600">
              Quedan registrados el motivo y los valores anteriores y nuevos. Las decisiones no
              cambian.
            </p>
            <form class="mt-3 space-y-4" (ngSubmit)="modificarCerrada()" novalidate>
              <app-campo
                etiqueta="Asunto"
                [obligatorio]="true"
                [error]="posterior.errorDe('asunto')"
              >
                <input class="campo" name="asuntoCerrada" maxlength="150" [(ngModel)]="asunto" />
              </app-campo>
              <app-campos-solicitud
                [campos]="actual.formulario.campos"
                [valores]="valores"
                [monedaBase]="monedaBase()"
                [error]="posterior.fallo()"
              />
              <app-campo
                etiqueta="Motivo del cambio"
                [obligatorio]="true"
                [error]="posterior.errorDe('motivo')"
              >
                <textarea
                  class="campo"
                  rows="3"
                  maxlength="2000"
                  name="motivoCerrada"
                  [(ngModel)]="motivoCambio"
                ></textarea>
              </app-campo>
              <div class="flex flex-wrap gap-2">
                <button type="submit" class="boton-primario" [disabled]="posterior.ocupado()">
                  Guardar cambios
                </button>
                <button type="button" class="boton-secundario" (click)="descartarCambio()">
                  Descartar
                </button>
              </div>
            </form>
          }
        </section>
      }

      @if (actual.acciones.cerrar) {
        <section class="mt-4">
          <button type="button" class="boton-primario" (click)="cerrar()">Cerrar solicitud</button>
        </section>
      }

      @if (actual.acciones.reasignar || actual.acciones.anular) {
        <section class="tarjeta mt-4" aria-labelledby="t-administrar">
          <h2 id="t-administrar" class="text-lg font-semibold">Administrar</h2>
          <app-mensajes [envio]="administracion" />
          @if (actual.acciones.reasignar) {
            <form class="mt-2 grid gap-3 sm:grid-cols-2" (ngSubmit)="reasignar()" novalidate>
              <app-campo etiqueta="Nuevo aprobador" [error]="administracion.errorDe('aprobadorId')">
                <select class="campo" name="aprobador" [(ngModel)]="aprobadorId">
                  <option value="">Seleccione</option>
                  @for (persona of aprobadores(); track persona.id) {
                    <option [value]="persona.id">{{ persona.nombre }}</option>
                  }
                </select>
              </app-campo>
              <app-campo
                etiqueta="Motivo de la reasignación"
                [error]="administracion.errorDe('motivo')"
              >
                <input class="campo" name="motivo" maxlength="2000" [(ngModel)]="motivo" />
              </app-campo>
              <div>
                <button
                  type="submit"
                  class="boton-secundario"
                  [disabled]="administracion.ocupado() || !aprobadorId || !motivo.trim()"
                >
                  Reasignar
                </button>
              </div>
            </form>
          }
          @if (actual.acciones.anular) {
            <button type="button" class="boton-peligro mt-3" (click)="anular()">
              Anular solicitud
            </button>
          }
        </section>
      }

      <section class="tarjeta mt-4">
        <app-historial [eventos]="actual.eventos" />
      </section>
    }
  `,
})
export class DetalleDeSolicitud {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly edicionEnvio = new Envio();
  protected readonly decision = new Envio();
  protected readonly administracion = new Envio();
  protected readonly posterior = new Envio();
  protected readonly modificando = signal(false);
  protected readonly solicitud = signal<Solicitud | null>(null);
  /** Solo en las solicitudes de gasto. */
  protected readonly gasto = signal<DetalleGasto | null>(null);
  protected readonly inaccesible = signal(false);
  protected readonly estadoGuardado = signal('');
  protected readonly aprobadores = signal<Referencia[]>([]);
  protected readonly texto = mostrar;
  protected readonly clases = CLASES;
  private readonly centros = signal<CentroCosto[]>([]);
  protected readonly autoguardado = new Autoguardado(() => this.persistir());

  protected valores: Edicion = {};
  protected asunto = '';
  protected respuesta = '';
  protected comentario = '';
  protected aprobadorId = '';
  protected motivo = '';
  protected motivoCambio = '';
  private id = '';
  private version = 0;
  private espera?: ReturnType<typeof setTimeout>;
  /** La misma clave para repetir un envío idéntico; otra si el contenido cambió. */
  private ultimoEnvio = { contenido: '', clave: '' };

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parametros) => void this.abrir(parametros.get('id') ?? ''));
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.espera);
      this.autoguardado.detener();
      void this.autoguardado.ahora().catch(() => undefined);
    });
  }

  protected monedaBase(): string {
    return this.acceso.empresa()?.moneda ?? '';
  }

  protected administra(): boolean {
    return this.acceso.acceso()?.permisos['solicitudes.eliminar'] === 'empresa';
  }

  protected lineasDe(valor: unknown) {
    return (Array.isArray(valor) ? valor : []) as {
      descripcion: string;
      clase: keyof typeof CLASES;
      cantidad: string;
      unidad: string;
      precio: string;
      tasa: string;
      total: string;
    }[];
  }

  protected nombreCentro(id: unknown): string {
    const centro = this.centros().find((c) => c.id === id);
    return centro ? `${centro.codigo} · ${centro.nombre}` : '—';
  }

  /** HU-025 CA1: solo desde una solicitud de compra aprobada. */
  protected puedeOrdenar(actual: Solicitud): boolean {
    return (
      actual.estado === 'Aprobada' &&
      actual.formulario.campos.some((c) => c.tipo === 'lineas') &&
      this.acceso.acceso()?.permisos['compras.crear'] === 'empresa'
    );
  }

  protected nombres(lista: Referencia[]): string {
    return lista.map((r) => r.nombre).join(', ');
  }

  private async abrir(id: string): Promise<void> {
    this.autoguardado.detener();
    await this.autoguardado.ahora().catch(() => undefined);
    this.id = id;
    this.solicitud.set(null);
    this.gasto.set(null);
    this.inaccesible.set(false);
    this.respuesta = this.comentario = this.motivo = this.aprobadorId = this.motivoCambio = '';
    this.modificando.set(false);
    for (const envio of [
      this.envio,
      this.edicionEnvio,
      this.decision,
      this.administracion,
      this.posterior,
    ]) {
      envio.limpiar();
    }
    await this.recargar();
  }

  /** Con `conservar`, no pisa lo que la persona está escribiendo. */
  protected async recargar(conservar = false): Promise<void> {
    clearTimeout(this.espera);
    let datos: Solicitud;
    try {
      datos = await this.api.get<Solicitud>(`/solicitudes/${this.id}`);
    } catch (error) {
      if (falloDe(error).estado === 404) {
        this.solicitud.set(null);
        this.inaccesible.set(true);
      } else {
        await this.envio.ejecutar(() => Promise.reject(error));
      }
      return;
    }
    if (!conservar || !datos.acciones.editar) {
      this.valores = aEdicion(datos.formulario.campos, datos.valores, this.monedaBase());
      this.asunto = datos.asunto;
      this.version = datos.version;
      this.autoguardado.reiniciar();
      this.estadoGuardado.set('');
    }
    this.solicitud.set(datos);
    await this.cargarGasto(datos);
    if (
      this.centros().length === 0 &&
      datos.formulario.campos.some((c) => c.id === 'centro_costo')
    ) {
      await this.envio.ejecutar(async () =>
        this.centros.set(await this.api.get<CentroCosto[]>('/centros-costo')),
      );
    }

    if (datos.acciones.editar) {
      this.autoguardado.iniciar((error) => this.edicionEnvio.fallo.set(falloDe(error)));
    } else {
      this.autoguardado.detener();
    }
    if (datos.acciones.reasignar && this.aprobadores().length === 0) {
      await this.envio.ejecutar(async () => {
        const opciones = await this.api.get<{ aprobadores: Referencia[] }>('/solicitudes/opciones');
        this.aprobadores.set(opciones.aprobadores);
      });
    }
    if (datos.adjuntos.some((a) => a.analisis === 'Pendiente' && !a.retiradoEn)) {
      this.espera = setTimeout(() => void this.recargar(true), ESPERA_ANALISIS_MS);
    }
  }

  /** Nombres, posibles duplicados y anulación; quien ya solo ve lo que decidió no los recibe. */
  private async cargarGasto(datos: Solicitud): Promise<void> {
    if (datos.soloLectura || !datos.formulario.campos.some((c) => c.tipo === 'categoria_gasto')) {
      return;
    }
    await this.envio.ejecutar(async () =>
      this.gasto.set(await this.api.get<DetalleGasto>(`/gastos/${datos.id}`)),
    );
  }

  private async persistir(): Promise<void> {
    const actual = this.solicitud();
    if (!actual) return;
    const { version } = await this.api.put<{ version: number }>(`/solicitudes/${actual.id}`, {
      version: this.version,
      asunto: this.asunto,
      valores: aValores(actual.formulario.campos, this.valores),
    });
    this.version = version;
    this.estadoGuardado.set(`Guardado a las ${new Date().toLocaleTimeString('es-PE')}.`);
  }

  protected async guardar(): Promise<void> {
    await this.edicionEnvio.ejecutar(() => this.autoguardado.ahora(), 'Cambios guardados.');
  }

  protected async enviar(): Promise<void> {
    const actual = this.solicitud();
    if (!actual) return;
    const reenvio = actual.acciones.reenviar;
    const confirmado = await this.confirmacion.pedir({
      titulo: reenvio ? 'Reenviar la solicitud' : 'Enviar la solicitud',
      texto: 'Después de enviarla no podrá editarla.',
      accion: reenvio ? 'Reenviar' : 'Enviar',
    });
    if (!confirmado) return;
    const enviada = await this.edicionEnvio.ejecutar(async () => {
      await this.autoguardado.ahora();
      const cuerpo = {
        version: this.version,
        ...(reenvio && this.respuesta.trim() ? { respuesta: this.respuesta.trim() } : {}),
      };
      const contenido = `${actual.id}:${JSON.stringify(cuerpo)}`;
      if (this.ultimoEnvio.contenido !== contenido) {
        this.ultimoEnvio = { contenido, clave: crypto.randomUUID() };
      }
      await this.api.post(
        `/solicitudes/${actual.id}/${reenvio ? 'reenviar' : 'enviar'}`,
        cuerpo,
        this.ultimoEnvio.clave,
      );
      this.autoguardado.detener();
    });
    if (!enviada) return;
    this.envio.hecho.set('Solicitud enviada.');
    await this.recargar();
  }

  protected async cancelar(): Promise<void> {
    const actual = this.solicitud();
    if (!actual) return;
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Cancelar la solicitud',
      texto: 'No podrá reabrirse.',
      accion: 'Cancelar solicitud',
      ...(actual.codigo ? { motivo: { etiqueta: 'Motivo', obligatorio: true } } : {}),
    });
    if (!respuesta) return;
    this.autoguardado.detener();
    await this.autoguardado.ahora().catch(() => undefined);
    await this.aplicar(
      this.edicionEnvio,
      'cancelar',
      { motivo: respuesta.motivo || undefined },
      'Solicitud cancelada.',
      this.version,
    );
  }

  protected async decidir(decision: Decision): Promise<void> {
    const comentario = this.comentario.trim();
    if (decision !== 'aprobar' && comentario.length < 10) {
      this.decision.fallo.set({
        estado: 422,
        codigo: 'VALIDACION',
        mensaje: 'Escriba un comentario de al menos 10 caracteres.',
        campo: 'comentario',
      });
      return;
    }
    const confirmado = await this.confirmacion.pedir({
      titulo: `${DECISION[decision]} la solicitud`,
      texto: 'La decisión no puede deshacerse.',
      accion: DECISION[decision],
    });
    if (!confirmado) return;
    await this.aplicar(
      this.decision,
      decision,
      { comentario: comentario || undefined },
      'Decisión registrada.',
    );
  }

  protected async reasignar(): Promise<void> {
    await this.aplicar(
      this.administracion,
      'reasignar',
      { aprobadorId: this.aprobadorId, motivo: this.motivo.trim() },
      'Solicitud reasignada.',
    );
  }

  protected async cerrar(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Cerrar la solicitud',
      texto: 'Quedará como atendida. Después solo se modifica con un permiso especial.',
      accion: 'Cerrar solicitud',
    });
    if (!confirmado) return;
    await this.aplicar(this.administracion, 'cerrar', {}, 'Solicitud cerrada.');
  }

  protected empezarCambio(): void {
    this.posterior.limpiar();
    this.motivoCambio = '';
    this.modificando.set(true);
  }

  protected async descartarCambio(): Promise<void> {
    this.modificando.set(false);
    this.posterior.limpiar();
    await this.recargar();
  }

  protected async modificarCerrada(): Promise<void> {
    const actual = this.solicitud();
    if (!actual) return;
    const hecho = await this.posterior.ejecutar(() =>
      this.api.put(`/solicitudes/${actual.id}/cerrada`, {
        version: actual.version,
        asunto: this.asunto,
        valores: aValores(actual.formulario.campos, this.valores),
        motivo: this.motivoCambio,
      }),
    );
    if (!hecho) return;
    this.modificando.set(false);
    this.envio.hecho.set('Cambios registrados.');
    await this.recargar();
  }

  protected async anular(): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Anular la solicitud',
      texto: 'Se avisará al solicitante.',
      accion: 'Anular',
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (!respuesta) return;
    await this.aplicar(
      this.administracion,
      'anular',
      { motivo: respuesta.motivo },
      'Solicitud anulada.',
    );
  }

  /** Si otra persona llegó antes (409), se muestra el estado vigente. */
  private async aplicar(
    envio: Envio,
    accion: string,
    cuerpo: object,
    mensaje: string,
    version = this.solicitud()?.version,
  ): Promise<void> {
    const hecho = await envio.ejecutar(
      () => this.api.post(`/solicitudes/${this.id}/${accion}`, { version, ...cuerpo }),
      mensaje,
    );
    if (hecho || envio.fallo()?.estado === 409) {
      // El resultado se anuncia arriba: la sección que lo originó puede desaparecer.
      this.envio.fallo.set(envio.fallo());
      this.envio.hecho.set(envio.hecho());
      envio.limpiar();
      await this.recargar();
    }
  }
}
