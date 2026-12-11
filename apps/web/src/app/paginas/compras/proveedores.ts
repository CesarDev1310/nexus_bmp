import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import type { Proveedor } from './modelos';

interface Edicion extends Omit<Proveedor, 'id' | 'cuenta'> {
  id: string | null;
  cuentaActual: string | null;
  cuenta: string;
  quitarCuenta: boolean;
}

const nuevo = (): Edicion => ({
  id: null,
  razonSocial: '',
  identificador: '',
  pais: 'PE',
  rubro: '',
  contactoNombre: '',
  contactoCorreo: '',
  contactoTelefono: '+51',
  condicionesPago: '',
  activo: true,
  version: 1,
  cuentaActual: null,
  cuenta: '',
  quitarCuenta: false,
});

const TEXTOS = [
  { campo: 'razonSocial', etiqueta: 'Razón social', maximo: 150 },
  { campo: 'identificador', etiqueta: 'Identificador tributario', maximo: 20 },
  { campo: 'pais', etiqueta: 'País (código de dos letras)', maximo: 2 },
  { campo: 'rubro', etiqueta: 'Rubro', maximo: 150 },
  { campo: 'contactoNombre', etiqueta: 'Persona de contacto', maximo: 150 },
  { campo: 'contactoCorreo', etiqueta: 'Correo de contacto', maximo: 254 },
  { campo: 'contactoTelefono', etiqueta: 'Teléfono de contacto', maximo: 16 },
  { campo: 'condicionesPago', etiqueta: 'Condiciones de pago', maximo: 150 },
] as const;

/** Directorio de proveedores (HU-023). */
@Component({
  selector: 'app-proveedores',
  imports: [FormsModule, Campo, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Proveedores</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="cargar(1)" role="search">
      <app-campo class="grow" etiqueta="Buscar por razón social o identificador">
        <input class="campo" name="buscar" maxlength="150" [(ngModel)]="buscar" />
      </app-campo>
      <button type="submit" class="boton-secundario">Buscar</button>
    </form>

    @if (lista(); as datos) {
      <ul class="tarjeta mt-4 divide-y divide-slate-200">
        @for (proveedor of datos.elementos; track proveedor.id) {
          <li class="flex flex-wrap items-center justify-between gap-2 py-2">
            <span class="min-w-0 break-words">
              <strong>{{ proveedor.razonSocial }}</strong>
              · {{ proveedor.pais }} {{ proveedor.identificador }} · {{ proveedor.rubro }}
              @if (proveedor.cuenta) {
                · Cuenta {{ proveedor.cuenta }}
              }
              @if (!proveedor.activo) {
                · Inactivo
              }
            </span>
            @if (gestiona('editar')) {
              <button
                type="button"
                class="boton-secundario"
                [attr.aria-label]="'Editar ' + proveedor.razonSocial"
                (click)="editar(proveedor)"
              >
                Editar
              </button>
            }
          </li>
        } @empty {
          <li class="py-2">No hay proveedores.</li>
        }
      </ul>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }

    @if (gestiona(edicion.id ? 'editar' : 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-proveedor">
        <h2 id="t-proveedor" class="text-lg font-semibold">
          {{ edicion.id ? 'Editar proveedor' : 'Nuevo proveedor' }}
        </h2>
        <app-mensajes [envio]="guardado" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          @for (texto of textos; track texto.campo) {
            <app-campo
              [etiqueta]="texto.etiqueta"
              [obligatorio]="true"
              [error]="guardado.errorDe(texto.campo)"
            >
              <input
                class="campo"
                [name]="texto.campo"
                [maxlength]="texto.maximo"
                [(ngModel)]="edicion[texto.campo]"
              />
            </app-campo>
          }
          <app-campo
            etiqueta="Número de cuenta"
            [ayuda]="
              edicion.cuentaActual
                ? 'Actual: ' + edicion.cuentaActual + '. Vacío para conservarla.'
                : 'Se guarda cifrada.'
            "
            [error]="guardado.errorDe('cuenta')"
          >
            <input
              class="campo"
              name="cuenta"
              maxlength="50"
              autocomplete="off"
              [disabled]="edicion.quitarCuenta"
              [(ngModel)]="edicion.cuenta"
            />
          </app-campo>
          <div>
            <label class="flex min-h-11 items-center gap-2">
              <input type="checkbox" class="size-6" name="activo" [(ngModel)]="edicion.activo" />
              Activo
            </label>
            @if (edicion.cuentaActual) {
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  class="size-6"
                  name="quitarCuenta"
                  [(ngModel)]="edicion.quitarCuenta"
                />
                Quitar la cuenta
              </label>
            }
          </div>
          <div class="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
              Guardar
            </button>
            @if (edicion.id) {
              <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
            }
          </div>
        </form>
      </section>
    }
  `,
})
export class Proveedores {
  private readonly api = inject(Api);
  private readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly lista = signal<Pagina<Proveedor> | null>(null);
  protected readonly textos = TEXTOS;
  protected buscar = '';
  protected edicion = nuevo();
  /** La misma clave al reintentar el alta: no crea dos proveedores. */
  private clave = crypto.randomUUID();

  constructor() {
    void this.cargar(1);
  }

  protected gestiona(operacion: 'crear' | 'editar'): boolean {
    return this.acceso.acceso()?.permisos[`compras.${operacion}`] === 'empresa';
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<Proveedor>>('/proveedores', { pagina, buscar: this.buscar }),
      ),
    );
  }

  protected editar({ cuenta, ...proveedor }: Proveedor): void {
    this.guardado.limpiar();
    this.edicion = { ...proveedor, cuentaActual: cuenta, cuenta: '', quitarCuenta: false };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = nuevo();
  }

  protected async guardar(): Promise<void> {
    const { id, version, cuenta, cuentaActual, quitarCuenta, ...datos } = this.edicion;
    // Sin `cuenta` el servidor conserva la que tiene; vacía, la quita.
    const nueva = quitarCuenta ? '' : cuenta.trim() || (cuentaActual ? undefined : '');
    const cuerpo = { ...datos, ...(nueva === undefined ? {} : { cuenta: nueva }) };
    const hecho = await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/proveedores/${id}`, { ...cuerpo, version });
      else await this.api.post('/proveedores', cuerpo, this.clave);
    }, 'Proveedor guardado.');
    if (!hecho) {
      // Si se corrige algo, es otro pedido.
      this.clave = crypto.randomUUID();
      return;
    }
    this.clave = crypto.randomUUID();
    this.edicion = nuevo();
    await this.cargar(this.lista()?.pagina ?? 1);
  }
}
