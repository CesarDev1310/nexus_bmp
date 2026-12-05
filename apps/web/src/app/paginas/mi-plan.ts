import { Component, computed, inject, signal } from '@angular/core';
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
  imports: [FechaPipe, Mensajes],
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

  protected readonly envio = new Envio();
  protected readonly datos = signal<MiPlan | null>(null);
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
    });
  }

  protected nombres(modulos: Modulo[]): string {
    return modulos.map((m) => NOMBRE_MODULO[m]).join(', ');
  }
}
