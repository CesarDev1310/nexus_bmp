import { Component, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import type { Etapa, Referencia, Ruta, TipoSolicitud } from '../solicitudes/modelos';
import type { Persona } from './empresa';
import { Etapas, etapasPorEnviar } from './etapas';

interface Simulacion {
  ruta: string | null;
  importeBase: string | null;
  monedaBase: string;
  etapas: { numero: number; aprobadores: Referencia[] }[];
}

const copiar = (etapas: Etapa[]): Etapa[] => etapas.map((e) => ({ ...e }));

/** Ruta por defecto, rutas condicionales y simulación (HU-019 y HU-060). */
@Component({
  selector: 'app-flujo',
  imports: [FormsModule, Campo, Mensajes, Etapas],
  template: `
    <section class="tarjeta mt-4" aria-labelledby="t-flujo">
      <h2 id="t-flujo" class="text-lg font-semibold">Flujo de aprobación</h2>
      <app-mensajes [envio]="envio" />
      <form class="mt-2" (ngSubmit)="activar()" novalidate>
        <h3 class="mt-3 font-semibold">Ruta por defecto</h3>
        <p class="text-sm text-slate-600">Se usa cuando ninguna otra ruta se cumple.</p>
        <app-etapas
          grupo="defecto"
          titulo="la ruta por defecto"
          [etapas]="etapas"
          [personas]="personas()"
          [roles]="roles()"
        />

        @for (ruta of rutas; track ruta; let i = $index) {
          <fieldset class="mt-5 rounded-md border-2 border-slate-300 p-3">
            <legend class="px-1 font-semibold">Ruta condicional {{ i + 1 }}</legend>
            <div class="grid gap-3 sm:grid-cols-3">
              <app-campo etiqueta="Nombre de la ruta" [obligatorio]="true">
                <input
                  class="campo"
                  maxlength="150"
                  [ngModelOptions]="{ standalone: true }"
                  [(ngModel)]="ruta.nombre"
                />
              </app-campo>
              <app-campo etiqueta="Importe desde" ayuda="Incluido, en moneda base.">
                <input
                  class="campo"
                  inputmode="decimal"
                  [ngModelOptions]="{ standalone: true }"
                  [(ngModel)]="ruta.importeDesde"
                />
              </app-campo>
              <app-campo etiqueta="Importe hasta" ayuda="Excluido, en moneda base.">
                <input
                  class="campo"
                  inputmode="decimal"
                  [ngModelOptions]="{ standalone: true }"
                  [(ngModel)]="ruta.importeHasta"
                />
              </app-campo>
            </div>
            <fieldset class="mt-3">
              <legend class="font-medium">Áreas (ninguna marcada es cualquiera)</legend>
              <div class="flex flex-wrap gap-x-4">
                @for (area of areas(); track area.id) {
                  <label class="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-6"
                      [checked]="ruta.areaIds.includes(area.id)"
                      (change)="alternar(ruta, area.id)"
                    />
                    {{ area.nombre }}
                  </label>
                }
              </div>
            </fieldset>
            <app-etapas
              [grupo]="'ruta-' + i"
              [titulo]="'la ruta ' + (i + 1)"
              [etapas]="ruta.etapas"
              [personas]="personas()"
              [roles]="roles()"
            />
            <button
              type="button"
              class="boton-peligro mt-3"
              [attr.aria-label]="'Quitar ruta ' + (i + 1)"
              (click)="rutas.splice(i, 1)"
            >
              Quitar ruta
            </button>
          </fieldset>
        }

        <div class="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            class="boton-secundario"
            [disabled]="rutas.length >= 10"
            (click)="agregarRuta()"
          >
            Agregar ruta condicional
          </button>
          @if (puedeEditar()) {
            <button
              type="submit"
              class="boton-primario"
              [disabled]="envio.ocupado() || etapas.length === 0"
            >
              Activar flujo
            </button>
          }
        </div>
      </form>
    </section>

    @if (puedeEditar()) {
      <section class="tarjeta mt-4" aria-labelledby="t-simular">
        <h2 id="t-simular" class="text-lg font-semibold">Simular la ruta</h2>
        <p class="text-sm text-slate-600">Prueba lo que está en pantalla sin activarlo.</p>
        <app-mensajes [envio]="prueba" />
        <form class="mt-2 grid gap-3 sm:grid-cols-4" (ngSubmit)="simular()" novalidate>
          <app-campo
            etiqueta="Quién pediría"
            [obligatorio]="true"
            [error]="prueba.errorDe('solicitanteId')"
          >
            <select class="campo" name="solicitante" [(ngModel)]="solicitanteId">
              @for (persona of personas(); track persona.id) {
                <option [ngValue]="persona.id">
                  {{ persona.nombres }} {{ persona.apellidos }}
                </option>
              }
            </select>
          </app-campo>
          <app-campo etiqueta="Importe" [error]="prueba.errorDe('importe')">
            <input class="campo" name="importe" inputmode="decimal" [(ngModel)]="importe" />
          </app-campo>
          <app-campo
            etiqueta="Moneda"
            ayuda="Vacía es la moneda base."
            [error]="prueba.errorDe('moneda')"
          >
            <input class="campo" name="moneda" maxlength="3" [(ngModel)]="moneda" />
          </app-campo>
          <app-campo etiqueta="Tipo de cambio" [error]="prueba.errorDe('tipoCambio')">
            <input class="campo" name="cambio" inputmode="decimal" [(ngModel)]="tipoCambio" />
          </app-campo>
          <div class="sm:col-span-4">
            <button type="submit" class="boton-secundario" [disabled]="prueba.ocupado()">
              Simular
            </button>
          </div>
        </form>
        @if (resultado(); as r) {
          <div class="mt-3" role="status">
            <p>
              <strong>{{ r.ruta ?? 'Ruta por defecto' }}</strong>
              @if (r.importeBase) {
                · {{ r.monedaBase }} {{ r.importeBase }}
              }
            </p>
            <ol class="list-decimal pl-6">
              @for (etapa of r.etapas; track etapa.numero) {
                <li>{{ nombres(etapa.aprobadores) || 'Sin aprobador' }}</li>
              }
            </ol>
          </div>
        }
      </section>
    }
  `,
})
export class Flujo implements OnInit {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  readonly tipo = input.required<TipoSolicitud>();
  readonly personas = input.required<Persona[]>();
  readonly roles = input.required<{ id: string; nombre: string }[]>();
  /** La versión del tipo cambia al activar. */
  readonly activado = output<void>();

  protected readonly puedeEditar = computed(() => this.acceso.puede('configuracion', 'editar'));
  protected readonly envio = new Envio();
  protected readonly prueba = new Envio();
  protected readonly areas = signal<Referencia[]>([]);
  protected readonly resultado = signal<Simulacion | null>(null);

  protected etapas: Etapa[] = [];
  protected rutas: Ruta[] = [];
  protected solicitanteId = '';
  protected importe = '';
  protected moneda = '';
  protected tipoCambio = '';

  ngOnInit(): void {
    const tipo = this.tipo();
    this.etapas = copiar(tipo.etapas ?? []);
    this.rutas = (tipo.rutas ?? []).map((r) => ({
      ...r,
      areaIds: [...r.areaIds],
      etapas: copiar(r.etapas),
    }));
    void this.envio.ejecutar(async () => {
      const areas = await this.api.get<(Referencia & { activa: boolean })[]>('/areas');
      this.areas.set(areas.filter((a) => a.activa));
    });
  }

  protected agregarRuta(): void {
    this.rutas.push({
      nombre: `Ruta ${this.rutas.length + 1}`,
      areaIds: [],
      importeDesde: null,
      importeHasta: null,
      etapas: [{ tipo: 'jefe_area' }],
    });
  }

  protected alternar(ruta: Ruta, areaId: string): void {
    ruta.areaIds = ruta.areaIds.includes(areaId)
      ? ruta.areaIds.filter((id) => id !== areaId)
      : [...ruta.areaIds, areaId];
  }

  protected nombres(personas: Referencia[]): string {
    return personas.map((p) => p.nombre).join(', ');
  }

  private definicion() {
    return {
      etapas: etapasPorEnviar(this.etapas),
      rutas: this.rutas.map((r) => ({
        nombre: r.nombre,
        areaIds: r.areaIds,
        importeDesde: r.importeDesde?.toString().trim() || null,
        importeHasta: r.importeHasta?.toString().trim() || null,
        etapas: etapasPorEnviar(r.etapas),
      })),
    };
  }

  protected async activar(): Promise<void> {
    const hecho = await this.envio.ejecutar(
      () =>
        this.api.put(`/tipos-solicitud/${this.tipo().id}/flujo`, {
          version: this.tipo().version,
          ...this.definicion(),
        }),
      'Flujo activado.',
    );
    if (hecho) this.activado.emit();
  }

  protected async simular(): Promise<void> {
    this.resultado.set(null);
    await this.prueba.ejecutar(async () => {
      this.resultado.set(
        await this.api.post<Simulacion>(`/tipos-solicitud/${this.tipo().id}/flujo/simular`, {
          ...this.definicion(),
          solicitanteId: this.solicitanteId,
          ...(this.importe ? { importe: this.importe.trim() } : {}),
          ...(this.moneda ? { moneda: this.moneda.trim().toUpperCase() } : {}),
          ...(this.tipoCambio ? { tipoCambio: this.tipoCambio.trim() } : {}),
        }),
      );
    });
  }
}
