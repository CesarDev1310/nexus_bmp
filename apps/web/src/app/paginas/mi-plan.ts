import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AccesoService } from '../nucleo/acceso.service';
import type { Modulo } from '../nucleo/acceso.service';
import { Api } from '../nucleo/api';
import { Envio } from '../nucleo/envio';
import { FechaPipe } from '../nucleo/formato';
import { NOMBRE_MODULO } from '../nucleo/modulos';
import { tamanoLegible } from '../nucleo/tamano';
import { Mensajes } from '../ui/mensajes';

interface MiPlan {
  suscripcion: { plan: string; inicio: string; fin: string; estado: string } | null;
  limites: {
    maxUsuarios: number | null;
    maxAlmacenamientoMb: number | null;
    modulos: Modulo[];
  } | null;
  usuariosActivos: number;
  usuariosInvitados: number;
  almacenamientoBytes: number;
  modulos: Modulo[];
  avisos: { recurso: 'usuarios' | 'almacenamiento'; nivel: number }[];
  corte: string;
}

interface VistaPago {
  id: string;
  plan: string;
  monto: number;
  moneda: string;
  meses: number;
  origen: 'manual' | 'automatico';
  estado: 'pendiente' | 'pagado' | 'fallido' | 'expirado';
  fecha: string;
  ultimoError: string | null;
}

/** HU-071: lo que la empresa puede pagar y lo que ya pagó. */
interface EstadoPagos {
  disponible: boolean;
  demostracion: boolean;
  suscripcion: { id: string; plan: string; fin: string; estado: string } | null;
  precio: { monto: number; moneda: string; meses: number } | null;
  puedePagar: boolean;
  motivo: string | null;
  metodo: { etiqueta: string; fecha: string } | null;
  renovacionAutomatica: boolean;
  graciaHasta: string | null;
  pagos: VistaPago[];
}

const ESTADO_PAGO: Record<VistaPago['estado'], string> = {
  pendiente: 'Pendiente',
  pagado: 'Pagado',
  fallido: 'Fallido',
  expirado: 'No completado',
};

interface Medidor {
  nombre: string;
  texto: string;
  /** Nulo cuando no hay límite contra el cual medir. */
  porciento: number | null;
  aviso: string | null;
}

/** Los días llegan sin hora: convertirlos a fecha los movería según la zona del equipo. */
const dia = (valor: string): string => valor.split('-').reverse().join('/');

/** Plan contratado y consumo de la propia empresa (HU-051). */
@Component({
  selector: 'app-mi-plan',
  imports: [FechaPipe, FormsModule, Mensajes],
  template: `
    <h1 class="titulo">Mi plan</h1>
    <app-mensajes [envio]="envio" />

    @if (datos(); as plan) {
      <section class="tarjeta mt-4">
        @if (plan.suscripcion; as actual) {
          <p class="break-words">
            <strong>{{ actual.plan }}</strong> · {{ fecha(actual.inicio) }} a
            {{ fecha(actual.fin) }} · Estado: <strong>{{ actual.estado }}</strong>
          </p>
        } @else {
          <p>No hay una suscripción vigente.</p>
        }
        <p class="mt-1 text-sm text-slate-600">Calculado el {{ plan.corte | fecha }}.</p>
      </section>

      @if (pagos(); as p) {
        <section class="tarjeta mt-4" aria-labelledby="t-pagos">
          <h2 id="t-pagos" class="text-lg font-semibold">Pagos y renovación</h2>
          @if (resultadoPago() === 'ok') {
            <p class="mt-2 font-medium text-green-800" role="status" data-testid="pago-ok">
              Recibimos su pago. Si no ve su plan renovado, actualice la página en unos segundos.
            </p>
          } @else if (resultadoPago() === 'fallido') {
            <p class="mt-2 font-medium text-red-800" role="alert" data-testid="pago-fallido">
              El pago no se completó. No se hizo ningún cobro; puede intentarlo de nuevo.
            </p>
          }
          @if (p.demostracion) {
            <p class="mt-2 text-sm text-amber-900" role="note">
              Pasarela de demostración: no se hace ningún cobro real.
            </p>
          }
          @if (p.graciaHasta) {
            <p class="mt-2 font-medium text-red-800" role="alert" data-testid="gracia">
              ⚠ No se pudo cobrar la renovación automática. Regularice el pago antes del
              {{ p.graciaHasta | fecha: false }} para evitar la suspensión de la empresa.
            </p>
          }
          @if (p.precio; as precio) {
            <p class="mt-2">
              Renovación por {{ precio.meses }} meses:
              <strong>{{ precio.moneda }} {{ precio.monto.toFixed(2) }}</strong>
            </p>
          }
          @if (p.puedePagar && puedeEditar()) {
            <div class="mt-3">
              <label class="flex min-h-11 items-center gap-2">
                <input type="checkbox" name="guardar" [(ngModel)]="guardarMetodo" />
                Guardar la tarjeta en el proveedor de pagos para renovar automáticamente
              </label>
              <p class="text-sm text-slate-600">
                La tarjeta se escribe en la página del proveedor. NEXUS no la recibe ni la guarda.
              </p>
              <button
                type="button"
                class="boton-primario mt-2"
                [disabled]="pago.ocupado()"
                (click)="pagar()"
              >
                {{ pago.ocupado() ? 'Abriendo el pago…' : 'Pagar la renovación' }}
              </button>
            </div>
          } @else if (p.motivo) {
            <p class="mt-2 text-slate-700" data-testid="motivo-pago">{{ p.motivo }}</p>
          }
          <app-mensajes [envio]="pago" />

          @if (p.metodo; as metodo) {
            <div class="mt-4" aria-labelledby="t-metodo" role="group">
              <h3 id="t-metodo" class="font-semibold">Método de pago guardado</h3>
              <p data-testid="metodo">{{ metodo.etiqueta }}</p>
              @if (puedeEditar()) {
                <label class="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    name="renovacion"
                    [ngModel]="p.renovacionAutomatica"
                    (ngModelChange)="renovacionAutomatica($event)"
                  />
                  Renovar automáticamente unos días antes del vencimiento
                </label>
                <button
                  type="button"
                  class="boton-secundario"
                  [disabled]="pago.ocupado()"
                  (click)="quitarMetodo()"
                >
                  Quitar el método guardado
                </button>
              }
            </div>
          }

          @if (p.pagos.length > 0) {
            <div class="mt-4 overflow-x-auto" tabindex="0">
              <table class="tabla">
                <caption class="sr-only">
                  Pagos del plan
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Monto</th>
                    <th scope="col">Cobro</th>
                    <th scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  @for (fila of p.pagos; track fila.id) {
                    <tr>
                      <td>{{ fila.fecha | fecha }}</td>
                      <td class="break-words">{{ fila.plan }}</td>
                      <td>{{ fila.moneda }} {{ fila.monto.toFixed(2) }}</td>
                      <td>{{ fila.origen === 'automatico' ? 'Automático' : 'Manual' }}</td>
                      <td>{{ estadoPago(fila.estado) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }

      <section class="tarjeta mt-4" aria-labelledby="t-consumo">
        <h2 id="t-consumo" class="text-lg font-semibold">Consumo</h2>
        <ul class="mt-2 space-y-4">
          @for (medidor of medidores(); track medidor.nombre) {
            <li>
              <div class="flex flex-wrap justify-between gap-x-3">
                <span>{{ medidor.nombre }}</span>
                <span class="font-semibold">{{ medidor.texto }}</span>
              </div>
              @if (medidor.porciento !== null) {
                <div class="mt-1 h-3 rounded-r bg-blue-100" aria-hidden="true">
                  <div
                    class="h-full rounded-r bg-blue-700"
                    [style.width.%]="medidor.porciento"
                  ></div>
                </div>
              }
              @if (medidor.aviso) {
                <p class="mt-1 font-medium text-red-800" role="alert">⚠ {{ medidor.aviso }}</p>
              }
            </li>
          }
        </ul>
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-modulos">
        <h2 id="t-modulos" class="text-lg font-semibold">Módulos habilitados</h2>
        <p class="mt-1 break-words">{{ nombres(plan.modulos) }}</p>
        @if (plan.limites; as limites) {
          <p class="mt-2 text-sm break-words text-slate-600">
            Incluidos en el plan: {{ nombres(limites.modulos) }}.
          </p>
        }
      </section>
    }
  `,
})
export class PaginaMiPlan {
  private readonly api = inject(Api);

  private readonly ruta = inject(ActivatedRoute);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly pago = new Envio();
  protected readonly datos = signal<MiPlan | null>(null);
  protected readonly pagos = signal<EstadoPagos | null>(null);
  protected readonly resultadoPago = signal<string | null>(null);
  protected guardarMetodo = false;
  protected readonly estadoPago = (estado: VistaPago['estado']): string => ESTADO_PAGO[estado];
  protected readonly fecha = dia;

  protected readonly medidores = computed<Medidor[]>(() => {
    const plan = this.datos();
    if (!plan) return [];
    const usuarios = plan.usuariosActivos + plan.usuariosInvitados;
    const maxUsuarios = plan.limites?.maxUsuarios ?? null;
    const maxBytes = plan.limites?.maxAlmacenamientoMb
      ? plan.limites.maxAlmacenamientoMb * 1024 * 1024
      : null;
    const avisoDe = (recurso: string): string | null => {
      const nivel = plan.avisos.find((a) => a.recurso === recurso)?.nivel;
      if (!nivel) return null;
      return nivel >= 100
        ? 'Llegó al límite del plan: las altas nuevas están bloqueadas.'
        : 'Superó el 80 % del límite del plan.';
    };
    const porciento = (valor: number, maximo: number | null) =>
      maximo === null ? null : Math.min(100, (valor * 100) / maximo);
    const detalle = `${plan.usuariosActivos} activos y ${plan.usuariosInvitados} invitados`;
    return [
      {
        nombre: 'Usuarios',
        texto: maxUsuarios === null ? `${detalle} · sin límite` : `${detalle} de ${maxUsuarios}`,
        porciento: porciento(usuarios, maxUsuarios),
        aviso: avisoDe('usuarios'),
      },
      {
        nombre: 'Almacenamiento',
        texto:
          tamanoLegible(plan.almacenamientoBytes) +
          (maxBytes === null ? ' · sin límite' : ` de ${tamanoLegible(maxBytes)}`),
        porciento: porciento(plan.almacenamientoBytes, maxBytes),
        aviso: avisoDe('almacenamiento'),
      },
    ];
  });

  constructor() {
    void this.envio.ejecutar(async () => {
      this.datos.set(await this.api.get<MiPlan>('/empresa/plan'));
      this.resultadoPago.set(this.ruta.snapshot.queryParamMap.get('pago'));
      this.pagos.set(await this.api.get<EstadoPagos>('/empresa/plan/pagos'));
    });
  }

  protected puedeEditar(): boolean {
    return this.acceso.puede('configuracion', 'editar');
  }

  /** La tarjeta se captura en la página del proveedor: hacia allá se lleva a la persona. */
  protected async pagar(): Promise<void> {
    await this.pago.ejecutar(async () => {
      const { urlPago } = await this.api.post<{ urlPago: string }>('/empresa/plan/pagos', {
        guardarMetodo: this.guardarMetodo,
      });
      window.location.assign(urlPago);
    });
  }

  protected async renovacionAutomatica(activar: boolean): Promise<void> {
    const hecho = await this.pago.ejecutar(
      () => this.api.put('/empresa/plan/pagos/renovacion-automatica', { activar }),
      activar ? 'Renovación automática activada.' : 'Renovación automática desactivada.',
    );
    await this.recargarPagos(hecho);
  }

  protected async quitarMetodo(): Promise<void> {
    const hecho = await this.pago.ejecutar(
      () => this.api.put('/empresa/plan/pagos/metodo/quitar', {}),
      'Se quitó el método guardado.',
    );
    await this.recargarPagos(hecho);
  }

  private async recargarPagos(hecho: boolean): Promise<void> {
    // Si falló, el estado en pantalla puede no coincidir con el del servidor: se vuelve a leer.
    void hecho;
    this.pagos.set(await this.api.get<EstadoPagos>('/empresa/plan/pagos'));
  }

  protected nombres(modulos: Modulo[]): string {
    return modulos.map((m) => NOMBRE_MODULO[m]).join(', ');
  }
}
