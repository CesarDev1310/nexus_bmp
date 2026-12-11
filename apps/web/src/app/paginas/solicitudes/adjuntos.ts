import { Component, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, guardarArchivo } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { SesionService } from '../../sesion/sesion.service';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import type { Adjunto, Solicitud } from './modelos';

const ESTADO_ANALISIS: Record<Adjunto['analisis'], string> = {
  Pendiente: 'Analizando…',
  Limpio: 'Disponible',
  Infectado: 'Bloqueado: contiene software malicioso',
};

const tamano = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Adjuntos de una solicitud (HU-034 y HU-087). */
@Component({
  selector: 'app-adjuntos',
  imports: [FormsModule, Mensajes],
  template: `
    <h2 id="t-adjuntos" class="text-lg font-semibold">Adjuntos</h2>
    <app-mensajes [envio]="envio" />

    @if (solicitud().formulario.adjuntos.length > 0) {
      <ul class="mt-2 list-disc pl-5 text-sm">
        @for (requisito of solicitud().formulario.adjuntos; track requisito.id) {
          <li>
            {{ requisito.nombre }}
            @if (requisito.obligatorio) {
              (obligatorio)
            }
            @if (cubierto(requisito.id)) {
              · adjuntado
            }
          </li>
        }
      </ul>
    }

    <ul class="mt-2 divide-y divide-slate-200">
      @for (adjunto of solicitud().adjuntos; track adjunto.id) {
        <li class="py-2">
          <p class="break-all" [class.line-through]="adjunto.retiradoEn">
            <strong>{{ adjunto.nombre }}</strong>
          </p>
          <p class="text-sm text-slate-700">
            {{ tamano(adjunto.tamano) }} · {{ estado[adjunto.analisis] }}
            @if (adjunto.sensible) {
              · Sensible
            }
            @if (adjunto.retiradoEn) {
              · Retirado
            }
          </p>
          <div class="mt-1 flex flex-wrap gap-2">
            @if (adjunto.analisis === 'Limpio') {
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Descargar ' + adjunto.nombre"
                (click)="descargar(adjunto)"
              >
                Descargar
              </button>
            }
            @if (puedeMarcar(adjunto)) {
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="
                  (adjunto.sensible ? 'Quitar marca de sensible: ' : 'Marcar sensible: ') +
                  adjunto.nombre
                "
                (click)="marcar(adjunto)"
              >
                {{ adjunto.sensible ? 'Quitar marca de sensible' : 'Marcar sensible' }}
              </button>
            }
            @if (solicitud().acciones.editar && !adjunto.retiradoEn) {
              <button
                type="button"
                class="boton-peligro"
                [attr.aria-label]="'Quitar ' + adjunto.nombre"
                (click)="retirar(adjunto)"
              >
                Quitar
              </button>
            }
          </div>
        </li>
      } @empty {
        <li class="py-2">Sin adjuntos.</li>
      }
    </ul>

    @if (solicitud().acciones.editar) {
      <div class="mt-3 grid gap-3 sm:grid-cols-2">
        @if (solicitud().formulario.adjuntos.length > 0) {
          <label class="block">
            <span class="mb-1 block font-medium">Corresponde a</span>
            <select class="campo" [(ngModel)]="requisito">
              <option value="">Otro documento</option>
              @for (item of solicitud().formulario.adjuntos; track item.id) {
                <option [value]="item.id">{{ item.nombre }}</option>
              }
            </select>
          </label>
        }
        <label class="block min-w-0">
          <span class="mb-1 block font-medium">Agregar archivo (hasta 10 MB)</span>
          <input
            class="campo"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"
            [disabled]="envio.ocupado()"
            (change)="subir($event)"
          />
        </label>
        <label class="flex min-h-11 items-center gap-2">
          <input type="checkbox" class="size-6" [(ngModel)]="sensible" />
          Es sensible
        </label>
      </div>
    }
  `,
})
export class Adjuntos {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);

  readonly solicitud = input.required<Solicitud>();
  /** Administra solicitudes en toda la empresa. */
  readonly administra = input(false);
  readonly cambio = output<void>();

  protected readonly envio = new Envio();
  protected readonly estado = ESTADO_ANALISIS;
  protected readonly tamano = tamano;
  protected requisito = '';
  protected sensible = false;

  private readonly esAutor = computed(
    () => this.solicitud().solicitante.id === this.sesion.sesion()?.usuario.id,
  );

  protected cubierto(requisito: string): boolean {
    return this.solicitud().adjuntos.some((a) => a.requisito === requisito && !a.retiradoEn);
  }

  protected puedeMarcar(adjunto: Adjunto): boolean {
    if (this.solicitud().soloLectura || adjunto.retiradoEn) return false;
    const quitaTrasEnvio = adjunto.sensible && this.solicitud().codigo !== null;
    return quitaTrasEnvio ? this.administra() : this.esAutor() || this.administra();
  }

  protected async subir(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    if (!archivo) return;
    const formulario = new FormData();
    if (this.requisito) formulario.set('requisito', this.requisito);
    formulario.set('sensible', String(this.sensible));
    formulario.set('archivo', archivo);
    await this.envio.ejecutar(async () => {
      await this.api.post(`/solicitudes/${this.solicitud().id}/adjuntos`, formulario);
      this.requisito = '';
      this.sensible = false;
      this.cambio.emit();
    }, 'Archivo agregado.');
    entrada.value = '';
  }

  protected async descargar(adjunto: Adjunto): Promise<void> {
    await this.envio.ejecutar(async () => {
      // El enlace vence a los 5 minutos y revalida los permisos al usarse.
      const { url } = await this.api.post<{ url: string }>(`/adjuntos/${adjunto.id}/enlace`);
      const { contenido } = await this.api.archivo(url.replace('/api/v1', ''));
      guardarArchivo(contenido, adjunto.nombre);
    });
  }

  protected async marcar(adjunto: Adjunto): Promise<void> {
    let motivo: string | undefined;
    if (adjunto.sensible && this.solicitud().codigo) {
      const respuesta = await this.confirmacion.pedir({
        titulo: 'Quitar la marca de sensible',
        texto: adjunto.nombre,
        accion: 'Quitar marca',
        motivo: { etiqueta: 'Motivo', obligatorio: true },
      });
      if (!respuesta) return;
      motivo = respuesta.motivo;
    }
    await this.envio.ejecutar(async () => {
      await this.api.put(`/adjuntos/${adjunto.id}/sensible`, {
        sensible: !adjunto.sensible,
        motivo,
      });
      this.cambio.emit();
    });
  }

  protected async retirar(adjunto: Adjunto): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Quitar adjunto',
      texto: adjunto.nombre,
      accion: 'Quitar',
    });
    if (!respuesta) return;
    await this.envio.ejecutar(async () => {
      await this.api.delete(`/solicitudes/${this.solicitud().id}/adjuntos/${adjunto.id}`);
      this.cambio.emit();
    });
  }
}
