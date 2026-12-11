import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import {
  type AdjuntoRequerido,
  type CampoFormulario,
  identificador,
  type TipoCampo,
  type TipoSolicitud,
} from '../solicitudes/modelos';
import type { Persona } from './empresa';
import { Flujo } from './flujo';

const TIPOS: { clave: TipoCampo; texto: string }[] = [
  { clave: 'texto', texto: 'Texto' },
  { clave: 'texto_largo', texto: 'Texto largo' },
  { clave: 'numero', texto: 'Número' },
  { clave: 'importe', texto: 'Importe' },
  { clave: 'fecha', texto: 'Fecha' },
  { clave: 'lista', texto: 'Lista' },
  { clave: 'casilla', texto: 'Casilla' },
];

interface CampoEditable extends CampoFormulario {
  /** Opciones de una lista, una por línea. */
  texto: string;
}

const editable = (campo: CampoFormulario): CampoEditable => ({
  ...campo,
  texto: (campo.opciones ?? []).join('\n'),
});

const limite = (campo: CampoEditable, valor: unknown): number | string | null => {
  if (valor === null || valor === undefined || valor === '') return null;
  return campo.tipo === 'fecha' ? String(valor) : Number(valor);
};

/** Formulario, adjuntos requeridos y flujo de un tipo de solicitud (HU-017 y HU-019). */
@Component({
  selector: 'app-tipo',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Flujo],
  template: `
    <p><a routerLink="/configuracion/tipos-solicitud">Volver a tipos de solicitud</a></p>
    <h1 class="titulo mt-2">{{ id ? 'Tipo de solicitud' : 'Nuevo tipo de solicitud' }}</h1>
    <app-mensajes [envio]="envio" />

    @if (listo() && actual()?.sistema) {
      <section class="tarjeta mt-4">
        <h2 class="text-lg font-semibold">{{ actual()?.nombre }}</h2>
        <p class="mt-1">
          Es un tipo de la plataforma: su formulario no se modifica. Aquí define su flujo de
          aprobación.
        </p>
      </section>
    }
    @if (listo() && !actual()?.sistema) {
      <form class="mt-4" (ngSubmit)="guardar()" novalidate>
        <section class="tarjeta" aria-labelledby="t-formulario">
          <h2 id="t-formulario" class="text-lg font-semibold">Formulario</h2>
          <div class="mt-3 grid gap-4 sm:grid-cols-2">
            <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="envio.errorDe('nombre')">
              <input class="campo" name="nombre" maxlength="150" [(ngModel)]="nombre" />
            </app-campo>
            <label class="flex min-h-11 items-center gap-2 self-end">
              <input type="checkbox" class="size-6" name="activo" [(ngModel)]="activo" />
              Admite solicitudes nuevas
            </label>
          </div>

          @for (campo of campos; track campo.id; let i = $index) {
            <fieldset class="mt-4 rounded-md border border-slate-300 p-3">
              <legend class="px-1 font-medium">Campo {{ i + 1 }}</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <app-campo etiqueta="Etiqueta" [obligatorio]="true">
                  <input
                    class="campo"
                    [name]="'etiqueta-' + campo.id"
                    maxlength="150"
                    [(ngModel)]="campo.etiqueta"
                  />
                </app-campo>
                <app-campo etiqueta="Tipo">
                  <select class="campo" [name]="'tipo-' + campo.id" [(ngModel)]="campo.tipo">
                    @for (tipo of tipos; track tipo.clave) {
                      <option [value]="tipo.clave">{{ tipo.texto }}</option>
                    }
                  </select>
                </app-campo>
                <app-campo etiqueta="Ayuda">
                  <input
                    class="campo"
                    [name]="'ayuda-' + campo.id"
                    maxlength="150"
                    [(ngModel)]="campo.ayuda"
                  />
                </app-campo>
                @if (campo.tipo === 'lista') {
                  <app-campo etiqueta="Opciones" ayuda="Una por línea." [obligatorio]="true">
                    <textarea
                      class="campo"
                      rows="3"
                      [name]="'opciones-' + campo.id"
                      [(ngModel)]="campo.texto"
                    ></textarea>
                  </app-campo>
                } @else if (campo.tipo !== 'casilla') {
                  <div class="grid grid-cols-2 gap-3">
                    <app-campo etiqueta="Mínimo">
                      <input
                        class="campo"
                        [type]="campo.tipo === 'fecha' ? 'date' : 'number'"
                        [name]="'minimo-' + campo.id"
                        [(ngModel)]="campo.minimo"
                      />
                    </app-campo>
                    <app-campo etiqueta="Máximo">
                      <input
                        class="campo"
                        [type]="campo.tipo === 'fecha' ? 'date' : 'number'"
                        [name]="'maximo-' + campo.id"
                        [(ngModel)]="campo.maximo"
                      />
                    </app-campo>
                  </div>
                }
              </div>
              <div class="mt-2 flex flex-wrap items-center gap-4">
                <label class="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    class="size-6"
                    [name]="'obligatorio-' + campo.id"
                    [(ngModel)]="campo.obligatorio"
                  />
                  Obligatorio
                </label>
                @if (campo.tipo === 'importe') {
                  <label class="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-6"
                      [name]="'principal-' + campo.id"
                      [(ngModel)]="campo.principal"
                    />
                    Importe principal
                  </label>
                }
                <button
                  type="button"
                  class="boton-secundario"
                  [disabled]="i === 0"
                  [attr.aria-label]="'Subir el campo ' + (i + 1)"
                  (click)="subir(i)"
                >
                  Subir
                </button>
                <button
                  type="button"
                  class="boton-peligro"
                  [attr.aria-label]="'Quitar el campo ' + (i + 1)"
                  (click)="campos.splice(i, 1)"
                >
                  Quitar
                </button>
              </div>
            </fieldset>
          }
          @if (envio.errorDe('campos'); as mensaje) {
            <p class="mt-2 text-red-700">{{ mensaje }}</p>
          }
          <button type="button" class="boton-secundario mt-3" (click)="agregarCampo()">
            Agregar campo
          </button>
        </section>

        <section class="tarjeta mt-4" aria-labelledby="t-adjuntos">
          <h2 id="t-adjuntos" class="text-lg font-semibold">Adjuntos requeridos</h2>
          @for (adjunto of adjuntos; track adjunto.id; let i = $index) {
            <div class="mt-3 flex flex-wrap items-end gap-3">
              <app-campo class="grow" [etiqueta]="'Nombre del adjunto ' + (i + 1)">
                <input
                  class="campo"
                  [name]="'adjunto-' + adjunto.id"
                  maxlength="150"
                  [(ngModel)]="adjunto.nombre"
                />
              </app-campo>
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  class="size-6"
                  [name]="'exigido-' + adjunto.id"
                  [(ngModel)]="adjunto.obligatorio"
                />
                Obligatorio
              </label>
              <button
                type="button"
                class="boton-peligro"
                [attr.aria-label]="'Quitar el adjunto ' + (i + 1)"
                (click)="adjuntos.splice(i, 1)"
              >
                Quitar
              </button>
            </div>
          }
          <button
            type="button"
            class="boton-secundario mt-3"
            [disabled]="adjuntos.length >= 10"
            (click)="agregarAdjunto()"
          >
            Agregar adjunto
          </button>
        </section>

        @if (acceso.puede('configuracion', id ? 'editar' : 'crear')) {
          <button type="submit" class="boton-primario mt-4" [disabled]="envio.ocupado()">
            Guardar tipo
          </button>
        }
      </form>
    }
    @if (listo()) {
      @if (actual(); as tipo) {
        <app-flujo
          [tipo]="tipo"
          [personas]="personas()"
          [roles]="roles()"
          (activado)="recargar()"
        />
      }
    }
  `,
})
export class Tipo {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly acceso = inject(AccesoService);
  protected id: string | null = inject(ActivatedRoute).snapshot.params['id'] ?? null;

  protected readonly tipos = TIPOS;
  protected readonly envio = new Envio();
  protected readonly listo = signal(false);
  /** Lo guardado: de ahí parte el editor del flujo. */
  protected readonly actual = signal<TipoSolicitud | null>(null);
  protected readonly personas = signal<Persona[]>([]);
  protected readonly roles = signal<{ id: string; nombre: string }[]>([]);

  protected nombre = '';
  protected activo = true;
  protected campos: CampoEditable[] = [];
  protected adjuntos: AdjuntoRequerido[] = [];
  private version = 1;

  constructor() {
    // Al crear se cambia de dirección y la pantalla se rehace: el aviso viaja con ella.
    const creado = (history.state as { creado?: boolean } | null)?.creado === true;
    void this.envio.ejecutar(
      async () => {
        const [personas, roles] = await Promise.all([
          this.api.todos<Persona>('/usuarios', { estado: 'Activo' }),
          this.api.get<{ id: string; nombre: string }[]>('/roles'),
        ]);
        this.personas.set(personas);
        this.roles.set(roles);
        if (this.id) await this.cargar();
        this.listo.set(true);
      },
      creado ? 'Tipo guardado.' : undefined,
    );
  }

  private async cargar(): Promise<void> {
    const tipo = await this.api.get<TipoSolicitud>(`/tipos-solicitud/${this.id}`);
    this.nombre = tipo.nombre;
    this.activo = tipo.activo;
    this.version = tipo.version;
    this.campos = tipo.campos.map(editable);
    this.adjuntos = tipo.adjuntos.map((a) => ({ ...a }));
    this.actual.set(tipo);
  }

  protected agregarCampo(): void {
    this.campos.push(
      editable({ id: identificador('c'), etiqueta: '', tipo: 'texto', obligatorio: false }),
    );
  }

  protected agregarAdjunto(): void {
    this.adjuntos.push({ id: identificador('a'), nombre: '', obligatorio: false });
  }

  protected subir(i: number): void {
    [this.campos[i - 1], this.campos[i]] = [this.campos[i], this.campos[i - 1]];
  }

  private definicion() {
    return {
      nombre: this.nombre,
      activo: this.activo,
      adjuntos: this.adjuntos,
      campos: this.campos.map(({ texto, ...campo }) => ({
        id: campo.id,
        etiqueta: campo.etiqueta,
        tipo: campo.tipo,
        ayuda: campo.ayuda || null,
        obligatorio: campo.obligatorio,
        minimo:
          campo.tipo === 'casilla' || campo.tipo === 'lista'
            ? null
            : limite({ ...campo, texto }, campo.minimo),
        maximo:
          campo.tipo === 'casilla' || campo.tipo === 'lista'
            ? null
            : limite({ ...campo, texto }, campo.maximo),
        opciones:
          campo.tipo === 'lista'
            ? texto
                .split('\n')
                .map((o) => o.trim())
                .filter(Boolean)
            : null,
        principal: campo.tipo === 'importe' && !!campo.principal,
      })),
    };
  }

  protected async guardar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      if (this.id) {
        await this.api.put(`/tipos-solicitud/${this.id}`, {
          ...this.definicion(),
          version: this.version,
        });
      } else {
        const { id } = await this.api.post<{ id: string }>('/tipos-solicitud', this.definicion());
        await this.router.navigate(['/configuracion/tipos-solicitud', id], {
          replaceUrl: true,
          state: { creado: true },
        });
        return;
      }
      await this.cargar();
    }, 'Tipo guardado.');
  }

  protected async recargar(): Promise<void> {
    await this.envio.ejecutar(() => this.cargar());
  }
}
