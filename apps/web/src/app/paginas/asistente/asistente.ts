import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import {
  enlaceDe,
  type EstadoAsistente,
  NOMBRE_FUENTE,
  type RespuestaAsistente,
} from '../../nucleo/ia';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

interface Turno {
  pregunta: string;
  respuesta: RespuestaAsistente;
}

/** Consultas en lenguaje natural sobre lo que la persona ya puede ver (HU-044). */
@Component({
  selector: 'app-asistente',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <h1 class="titulo">Asistente</h1>
    <p class="mt-1 text-sm text-slate-600">
      Responde con los registros a los que usted tiene acceso y cita de dónde sale cada dato. Solo
      consulta: no aprueba, rechaza ni modifica nada. Lo que escriba queda en un registro que revisa
      quien audita la empresa.
    </p>
    <app-mensajes [envio]="envio" />

    @if (estado(); as actual) {
      @if (actual.demostracion) {
        <p class="tarjeta mt-4 border-amber-600" role="note">
          <strong>Modo de demostración.</strong> No hay un modelo de IA conectado: las respuestas se
          arman con los propios registros.
        </p>
      }
      @if (!actual.habilitado) {
        <section class="tarjeta mt-4" aria-labelledby="t-apagado">
          <h2 id="t-apagado" class="text-lg font-semibold">El asistente no está habilitado</h2>
          <p class="mt-1">
            Su empresa decide si los datos pueden consultarse con el asistente.
            @if (acceso.puede('configuracion', 'editar')) {
              <a routerLink="/configuracion/asistente">Habilitarlo en Configuración</a>.
            } @else {
              Pida a quien administra la empresa que lo habilite.
            }
          </p>
        </section>
      } @else if (!actual.disponible) {
        <p class="tarjeta mt-4" role="alert">No hay un proveedor de IA configurado.</p>
      } @else {
        <form class="tarjeta mt-4" (ngSubmit)="preguntar()" novalidate>
          <app-campo
            etiqueta="Pregunta"
            ayuda="Por ejemplo: ¿en qué estado está la solicitud de laptops?"
            [error]="envio.errorDe('pregunta')"
          >
            <textarea
              class="campo"
              name="pregunta"
              rows="3"
              maxlength="500"
              [(ngModel)]="texto"
            ></textarea>
          </app-campo>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
              {{ envio.ocupado() ? 'Consultando…' : 'Preguntar' }}
            </button>
            <span class="text-sm text-slate-600">
              Consultas restantes esta hora: {{ actual.consultasRestantes }} de
              {{ actual.consultasPorHora }}
            </span>
          </div>
        </form>
      }
    }

    <div class="mt-4 space-y-4" role="log" aria-live="polite" aria-label="Conversación">
      @for (turno of turnos(); track $index) {
        <article class="tarjeta">
          <h2 class="text-base font-semibold break-words">{{ turno.pregunta }}</h2>
          <p class="mt-2 break-words whitespace-pre-wrap" data-testid="respuesta">
            {{ turno.respuesta.respuesta }}
          </p>
          @if (turno.respuesta.resultado === 'sin_informacion') {
            <p class="mt-2 text-sm text-slate-600">
              No hay registros suficientes que citar. Pruebe con otras palabras.
            </p>
          } @else {
            <section class="mt-3" [attr.aria-label]="'Fuentes de: ' + turno.pregunta">
              <h3 class="text-sm font-semibold">Fuentes</h3>
              <ul class="mt-1 space-y-1">
                @for (fuente of turno.respuesta.fuentes; track fuente.n) {
                  <li class="break-words">
                    [{{ fuente.n }}] {{ nombreFuente(fuente.tipo) }}:
                    <a
                      [routerLink]="destino(fuente.enlace).ruta"
                      [queryParams]="destino(fuente.enlace).params"
                      >{{ fuente.titulo }}</a
                    >
                  </li>
                }
              </ul>
            </section>
          }
        </article>
      }
    </div>
  `,
})
export class Asistente {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly estado = signal<EstadoAsistente | null>(null);
  protected readonly turnos = signal<Turno[]>([]);
  protected texto = '';
  protected readonly nombreFuente = (tipo: string): string => NOMBRE_FUENTE[tipo] ?? tipo;
  protected readonly destino = enlaceDe;

  constructor() {
    void this.envio.ejecutar(async () => {
      this.estado.set(await this.api.get<EstadoAsistente>('/ia/estado'));
    });
  }

  protected async preguntar(): Promise<void> {
    const pregunta = this.texto.trim();
    if (!pregunta) return;
    const hecho = await this.envio.ejecutar(async () => {
      const respuesta = await this.api.post<RespuestaAsistente>('/ia/consultas', { pregunta });
      this.turnos.update((t) => [{ pregunta, respuesta }, ...t]);
    });
    if (hecho) this.texto = '';
    // El límite por hora cambió con esta consulta.
    this.estado.set(await this.api.get<EstadoAsistente>('/ia/estado').catch(() => this.estado()));
  }
}
