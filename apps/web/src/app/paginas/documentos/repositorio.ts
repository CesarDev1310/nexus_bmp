import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, guardarArchivo, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { dia } from '../gastos/modelos';
import { VencimientoDocumento } from './vencimiento';
import {
  type Documento,
  ENTIDADES_DOCUMENTO,
  type EntidadTipo,
  type VersionDocumento,
} from './modelos';

const ESPERA_ANALISIS_MS = 5000;
const ADMITIDOS = '.pdf,.jpg,.jpeg,.png,.docx,.xlsx';

const ESTADO_ANALISIS: Record<VersionDocumento['analisis'], string> = {
  Pendiente: 'Analizando…',
  Limpio: 'Disponible',
  Infectado: 'Bloqueado: contiene software malicioso',
};

interface Ficha {
  nombre: string;
  categoria: string;
  etiquetas: string;
  sensible: boolean;
}

const fichaVacia = (): Ficha => ({ nombre: '', categoria: '', etiquetas: '', sensible: false });

/**
 * Lista y carga de documentos (HU-063). Con `entidadTipo` y `entidadId` muestra solo los de ese
 * registro; sin ellos, el repositorio completo con sus filtros.
 */
@Component({
  selector: 'app-repositorio-documentos',
  imports: [FormsModule, FechaPipe, Campo, Mensajes, Paginador, VencimientoDocumento],
  host: { class: 'block' },
  template: `
    <app-mensajes [envio]="envio" />

    @if (!entidadId()) {
      <form class="mt-3 grid gap-3 sm:grid-cols-4" (ngSubmit)="cargar(1)" role="search">
        <app-campo etiqueta="Nombre">
          <input class="campo" name="buscar" maxlength="150" [(ngModel)]="buscar" />
        </app-campo>
        <app-campo etiqueta="Categoría">
          <input class="campo" name="categoria" maxlength="60" [(ngModel)]="categoria" />
        </app-campo>
        <app-campo etiqueta="Etiqueta">
          <input class="campo" name="etiqueta" maxlength="40" [(ngModel)]="etiqueta" />
        </app-campo>
        <app-campo etiqueta="Asociado a">
          <select class="campo" name="tipo" [(ngModel)]="tipo">
            <option value="">Cualquiera</option>
            @for (opcion of tipos; track opcion.clave) {
              <option [value]="opcion.clave">{{ opcion.texto }}</option>
            }
          </select>
        </app-campo>
        <div><button type="submit" class="boton-secundario">Buscar</button></div>
      </form>
    }

    @if (lista(); as datos) {
      <ul class="mt-3 divide-y divide-slate-200">
        @for (documento of datos.elementos; track documento.id) {
          <li class="py-3">
            <p class="break-words">
              <strong>{{ documento.nombre }}</strong>
              · {{ documento.categoria }} · {{ nombreEntidad[documento.entidadTipo] }}
              @if (documento.sensible) {
                · Sensible
              }
            </p>
            @if (documento.etiquetas.length > 0) {
              <p class="text-sm text-slate-600">Etiquetas: {{ documento.etiquetas.join(', ') }}</p>
            }
            @if (documento.venceEl) {
              <p class="text-sm">Vence el {{ fecha(documento.venceEl) }}</p>
            }
            <ul class="mt-1 text-sm">
              @for (version of documento.versiones; track version.id) {
                <li class="flex flex-wrap items-center gap-2 py-1">
                  <span class="min-w-0 break-all">
                    Versión {{ version.numero }}: {{ version.nombreArchivo }} ·
                    {{ version.autor.nombre }} · {{ version.fecha | fecha }} ·
                    {{ analisis[version.analisis] }}
                  </span>
                  @if (version.analisis === 'Limpio') {
                    <button
                      type="button"
                      class="boton-secundario"
                      [attr.aria-label]="
                        'Descargar la versión ' + version.numero + ' de ' + documento.nombre
                      "
                      (click)="descargar(documento, version)"
                    >
                      Descargar
                    </button>
                  }
                </li>
              }
            </ul>
            <div class="mt-1 flex flex-wrap items-end gap-2">
              @if (documento.acciones.editar) {
                <label class="block min-w-0 text-sm">
                  <span class="mb-1 block">Nueva versión de {{ documento.nombre }}</span>
                  <input
                    class="campo"
                    type="file"
                    [accept]="admitidos"
                    [disabled]="envio.ocupado()"
                    (change)="nuevaVersion(documento, $event)"
                  />
                </label>
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-label]="'Editar ' + documento.nombre"
                  (click)="editar(documento)"
                >
                  Editar
                </button>
                <button
                  type="button"
                  class="boton-secundario"
                  [attr.aria-label]="'Vencimiento de ' + documento.nombre"
                  [attr.aria-expanded]="venciendo() === documento.id"
                  (click)="alternarVencimiento(documento.id)"
                >
                  Vencimiento
                </button>
              }
              @if (documento.acciones.eliminar) {
                <button
                  type="button"
                  class="boton-peligro"
                  [attr.aria-label]="'Eliminar ' + documento.nombre"
                  (click)="eliminar(documento)"
                >
                  Eliminar
                </button>
              }
            </div>
            @if (venciendo() === documento.id) {
              <app-vencimiento-documento
                [documento]="documento"
                (guardado)="vencimientoGuardado()"
              />
            }
          </li>
        } @empty {
          <li class="py-2">No hay documentos.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }

    @if (editando() || puedeCargar()) {
      <form class="mt-4 border-t border-slate-200 pt-3" (ngSubmit)="guardar()" novalidate>
        <h3 class="font-semibold">{{ editando() ? 'Editar documento' : 'Agregar documento' }}</h3>
        <app-mensajes [envio]="guardado" />
        <div class="mt-2 grid gap-3 sm:grid-cols-2">
          <app-campo
            etiqueta="Nombre del documento"
            [obligatorio]="true"
            [error]="guardado.errorDe('nombre')"
          >
            <input class="campo" name="nombre" maxlength="150" [(ngModel)]="ficha.nombre" />
          </app-campo>
          <app-campo
            etiqueta="Categoría del documento"
            [obligatorio]="true"
            [error]="guardado.errorDe('categoria')"
          >
            <input
              class="campo"
              name="categoriaNueva"
              maxlength="60"
              [(ngModel)]="ficha.categoria"
            />
          </app-campo>
          <app-campo
            etiqueta="Etiquetas"
            ayuda="Separadas por comas."
            [error]="guardado.errorDe('etiquetas')"
          >
            <input class="campo" name="etiquetas" maxlength="500" [(ngModel)]="ficha.etiquetas" />
          </app-campo>
          @if (!editando() && !entidadId() && areas().length > 0) {
            <app-campo etiqueta="Pertenece a" [error]="guardado.errorDe('entidadId')">
              <select class="campo" name="area" [(ngModel)]="areaId">
                <option value="">Toda la empresa</option>
                @for (area of areas(); track area.id) {
                  <option [value]="area.id">Área {{ area.nombre }}</option>
                }
              </select>
            </app-campo>
          }
          @if (!editando()) {
            <app-campo
              etiqueta="Archivo (hasta 10 MB)"
              [obligatorio]="true"
              [error]="guardado.errorDe('archivo')"
            >
              <input class="campo" type="file" [accept]="admitidos" (change)="elegir($event)" />
            </app-campo>
          }
          <label class="flex min-h-11 items-center gap-2">
            <input type="checkbox" class="size-6" name="sensible" [(ngModel)]="ficha.sensible" />
            Es sensible
          </label>
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
            {{ editando() ? 'Guardar documento' : 'Cargar documento' }}
          </button>
          @if (editando()) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>
    }
  `,
})
export class RepositorioDocumentos {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly acceso = inject(AccesoService);

  readonly entidadTipo = input<EntidadTipo | null>(null);
  readonly entidadId = input<string | null>(null);
  /** Se agregó o se quitó un documento. */
  readonly cambio = output<void>();

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly lista = signal<Pagina<Documento> | null>(null);
  protected readonly areas = signal<{ id: string; nombre: string }[]>([]);
  protected readonly editando = signal<Documento | null>(null);
  protected readonly venciendo = signal<string | null>(null);
  protected readonly fecha = dia;
  protected readonly puedeCargar = computed(() => this.acceso.puede('documentos', 'crear'));
  protected readonly analisis = ESTADO_ANALISIS;
  protected readonly nombreEntidad = ENTIDADES_DOCUMENTO;
  protected readonly admitidos = ADMITIDOS;
  protected readonly tipos = Object.entries(ENTIDADES_DOCUMENTO).map(([clave, texto]) => ({
    clave,
    texto,
  }));

  protected buscar = '';
  protected categoria = '';
  protected etiqueta = '';
  protected tipo = '';
  protected areaId = '';
  protected ficha = fichaVacia();
  private archivo: File | null = null;
  private selector: HTMLInputElement | null = null;
  private espera?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      this.entidadId();
      untracked(() => void this.cargar(1));
    });
    // La lista de áreas solo la lee quien administra la configuración; los demás cargan para
    // toda la empresa o desde el registro.
    if (this.acceso.puede('configuracion')) {
      void this.api
        .get<{ id: string; nombre: string; activa: boolean }[]>('/areas')
        .then((areas) => this.areas.set(areas.filter((a) => a.activa)))
        .catch(() => undefined);
    }
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  protected async cargar(pagina: number): Promise<void> {
    clearTimeout(this.espera);
    const propios = this.entidadId();
    await this.envio.ejecutar(async () => {
      const datos = await this.api.get<Pagina<Documento>>('/documentos', {
        pagina,
        buscar: this.buscar,
        categoria: this.categoria,
        etiqueta: this.etiqueta,
        entidadTipo: propios ? this.entidadTipo() : this.tipo,
        entidadId: propios,
      });
      this.lista.set(datos);
      const pendiente = datos.elementos.some((d) =>
        d.versiones.some((v) => v.analisis === 'Pendiente'),
      );
      if (pendiente) {
        this.espera = setTimeout(() => void this.cargar(pagina), ESPERA_ANALISIS_MS);
      }
    });
  }

  protected alternarVencimiento(id: string): void {
    this.venciendo.set(this.venciendo() === id ? null : id);
  }

  protected async vencimientoGuardado(): Promise<void> {
    this.venciendo.set(null);
    await this.recargar();
    this.envio.hecho.set('Vencimiento guardado.');
  }

  private recargar(): Promise<void> {
    return this.cargar(this.lista()?.pagina ?? 1);
  }

  protected elegir(evento: Event): void {
    this.selector = evento.target as HTMLInputElement;
    this.archivo = this.selector.files?.[0] ?? null;
  }

  protected editar(documento: Documento): void {
    this.guardado.limpiar();
    this.editando.set(documento);
    const { nombre, categoria, etiquetas, sensible } = documento;
    this.ficha = { nombre, categoria, etiquetas: etiquetas.join(', '), sensible };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.editando.set(null);
    this.ficha = fichaVacia();
  }

  protected async guardar(): Promise<void> {
    const actual = this.editando();
    const etiquetas = this.ficha.etiquetas
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    const hecho = await this.guardado.ejecutar(async () => {
      if (actual) {
        await this.api.put(`/documentos/${actual.id}`, {
          ...this.ficha,
          etiquetas,
          version: actual.version,
        });
        return;
      }
      const cuerpo = new FormData();
      if (this.archivo) cuerpo.append('archivo', this.archivo);
      cuerpo.append('nombre', this.ficha.nombre);
      cuerpo.append('categoria', this.ficha.categoria);
      cuerpo.append('etiquetas', etiquetas.join(','));
      cuerpo.append('sensible', String(this.ficha.sensible));
      const entidad = this.entidadId() ?? this.areaId;
      cuerpo.append(
        'entidadTipo',
        this.entidadTipo() ?? (this.areaId ? 'area' : ('empresa' satisfies EntidadTipo)),
      );
      if (entidad) cuerpo.append('entidadId', entidad);
      await this.api.post('/documentos', cuerpo);
    }, 'Documento guardado.');
    if (!hecho) return;
    this.editando.set(null);
    this.ficha = fichaVacia();
    this.archivo = null;
    if (this.selector) this.selector.value = '';
    await this.recargar();
    this.cambio.emit();
  }

  protected async nuevaVersion(documento: Documento, evento: Event): Promise<void> {
    const selector = evento.target as HTMLInputElement;
    const archivo = selector.files?.[0];
    if (!archivo) return;
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    const hecho = await this.envio.ejecutar(
      () => this.api.post(`/documentos/${documento.id}/versiones`, cuerpo),
      'Versión cargada.',
    );
    selector.value = '';
    if (hecho) await this.recargar();
  }

  protected async descargar(documento: Documento, version: VersionDocumento): Promise<void> {
    await this.envio.ejecutar(async () => {
      const { url } = await this.api.post<{ url: string }>(
        `/documentos/${documento.id}/versiones/${version.id}/enlace`,
      );
      const { contenido } = await this.api.archivo(url.replace('/api/v1', ''));
      guardarArchivo(contenido, version.nombreArchivo);
    });
  }

  protected async eliminar(documento: Documento): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar "${documento.nombre}"`,
      texto: 'Dejará de verse. Los archivos se conservan para trazabilidad.',
      accion: 'Eliminar',
    });
    if (!confirmado) return;
    const hecho = await this.envio.ejecutar(
      () => this.api.delete(`/documentos/${documento.id}`),
      'Documento eliminado.',
    );
    if (!hecho) return;
    await this.recargar();
    this.cambio.emit();
  }
}
