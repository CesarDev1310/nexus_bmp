import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService, type Modulo, type Operacion } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { NOMBRE_MODULO } from '../../nucleo/modulos';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

interface Permiso {
  modulo: Modulo;
  operacion: Operacion;
  alcance: string;
}

interface Rol {
  id: string;
  clave: string | null;
  nombre: string;
  permisos: Permiso[];
  especiales: string[];
  version: number;
  usuarios: number;
}

const OPERACIONES: { clave: Operacion; texto: string }[] = [
  { clave: 'consultar', texto: 'Consultar' },
  { clave: 'crear', texto: 'Crear' },
  { clave: 'editar', texto: 'Editar' },
  { clave: 'aprobar', texto: 'Aprobar' },
  { clave: 'eliminar', texto: 'Desactivar o eliminar' },
  { clave: 'exportar', texto: 'Exportar' },
];

const ESPECIALES = [
  { clave: 'documentos.sensibles', texto: 'Ver documentos sensibles' },
  { clave: 'solicitudes.modificar_cerradas', texto: 'Modificar solicitudes cerradas' },
  { clave: 'gastos.anular', texto: 'Anular gastos' },
];

interface Edicion {
  id: string | null;
  nombre: string;
  version: number;
  /** Alcance por `modulo.operacion`; vacío es sin permiso. */
  alcances: Record<string, string>;
  especiales: Set<string>;
}

const vacia = (): Edicion => ({
  id: null,
  nombre: '',
  version: 1,
  alcances: {},
  especiales: new Set(),
});

/** Roles y permisos por módulo, operación y alcance (HU-009). */
@Component({
  selector: 'app-roles',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Roles y permisos</h1>
    <app-mensajes [envio]="envio" />

    <ul class="tarjeta mt-4 divide-y divide-slate-200">
      @for (rol of roles(); track rol.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="min-w-0 break-words">
            <strong>{{ rol.nombre }}</strong> · {{ rol.usuarios }}
            {{ rol.usuarios === 1 ? 'usuario' : 'usuarios' }}
            @if (rol.clave) {
              · Predefinido
            }
          </span>
          <span class="flex flex-wrap gap-2">
            <button
              type="button"
              class="boton-secundario"
              [attr.aria-label]="'Ver y editar ' + rol.nombre"
              (click)="editar(rol)"
            >
              Ver y editar
            </button>
            @if (!rol.clave && acceso.puede('configuracion', 'eliminar')) {
              <button
                type="button"
                class="boton-peligro"
                [attr.aria-label]="'Eliminar ' + rol.nombre"
                (click)="eliminar(rol)"
              >
                Eliminar
              </button>
            }
          </span>
        </li>
      }
    </ul>

    <section class="tarjeta mt-4" aria-labelledby="t-rol">
      <h2 id="t-rol" class="text-lg font-semibold">
        {{ edicion.id ? 'Editar rol' : 'Nuevo rol' }}
      </h2>
      <app-mensajes [envio]="guardado" />
      <form class="mt-3" (ngSubmit)="guardar()" novalidate>
        <app-campo etiqueta="Nombre" [obligatorio]="true" [error]="guardado.errorDe('nombre')">
          <input
            class="campo max-w-sm"
            name="nombre"
            maxlength="150"
            [(ngModel)]="edicion.nombre"
          />
        </app-campo>
        <div class="mt-3 overflow-x-auto">
          <table class="tabla">
            <caption class="pb-2 text-left">
              Alcance de cada operación por módulo habilitado
            </caption>
            <thead>
              <tr>
                <th scope="col">Módulo</th>
                @for (op of operaciones; track op.clave) {
                  <th scope="col">{{ op.texto }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (modulo of modulos(); track modulo) {
                <tr>
                  <th scope="row">{{ nombre[modulo] }}</th>
                  @for (op of operaciones; track op.clave) {
                    <td>
                      <select
                        class="campo min-w-28"
                        [name]="modulo + '.' + op.clave"
                        [attr.aria-label]="op.texto + ' en ' + nombre[modulo]"
                        [(ngModel)]="edicion.alcances[modulo + '.' + op.clave]"
                      >
                        <option [ngValue]="undefined">No</option>
                        <option value="propios">Propios</option>
                        <option value="area">Área</option>
                        <option value="empresa">Empresa</option>
                      </select>
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        <fieldset class="mt-3">
          <legend class="font-medium">Permisos especiales</legend>
          @for (especial of especiales; track especial.clave) {
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                class="size-6"
                [name]="especial.clave"
                [ngModel]="edicion.especiales.has(especial.clave)"
                (ngModelChange)="marcar(especial.clave, $event)"
              />
              {{ especial.texto }}
            </label>
          }
        </fieldset>
        <div class="mt-3 flex flex-wrap gap-2">
          @if (acceso.puede('configuracion', edicion.id ? 'editar' : 'crear')) {
            <button type="submit" class="boton-primario" [disabled]="guardado.ocupado()">
              Guardar rol
            </button>
          }
          @if (edicion.id) {
            <button type="button" class="boton-secundario" (click)="descartar()">Cancelar</button>
          }
        </div>
      </form>
    </section>
  `,
})
export class Roles {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly acceso = inject(AccesoService);

  protected readonly nombre = NOMBRE_MODULO;
  protected readonly operaciones = OPERACIONES;
  protected readonly especiales = ESPECIALES;
  protected readonly envio = new Envio();
  protected readonly guardado = new Envio();
  protected readonly roles = signal<Rol[]>([]);
  protected edicion = vacia();

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  protected modulos(): Modulo[] {
    return this.acceso.empresa()?.modulos ?? [];
  }

  private async cargar(): Promise<void> {
    this.roles.set(await this.api.get<Rol[]>('/roles'));
  }

  protected editar(rol: Rol): void {
    this.guardado.limpiar();
    this.edicion = {
      id: rol.id,
      nombre: rol.nombre,
      version: rol.version,
      alcances: Object.fromEntries(
        rol.permisos.map((p) => [`${p.modulo}.${p.operacion}`, p.alcance]),
      ),
      especiales: new Set(rol.especiales),
    };
  }

  protected descartar(): void {
    this.guardado.limpiar();
    this.edicion = vacia();
  }

  protected marcar(clave: string, marcado: boolean): void {
    if (marcado) this.edicion.especiales.add(clave);
    else this.edicion.especiales.delete(clave);
  }

  protected async guardar(): Promise<void> {
    const { id, version, nombre, alcances, especiales } = this.edicion;
    const permisos = Object.entries(alcances)
      .filter(([, alcance]) => !!alcance)
      .map(([clave, alcance]) => {
        const [modulo, operacion] = clave.split('.');
        return { modulo, operacion, alcance };
      });
    const datos = { nombre, permisos, especiales: [...especiales] };
    await this.guardado.ejecutar(async () => {
      if (id) await this.api.put(`/roles/${id}`, { ...datos, version });
      else await this.api.post('/roles', datos);
      this.edicion = vacia();
      await this.cargar();
    }, 'Rol guardado.');
  }

  protected async eliminar(rol: Rol): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: `Eliminar el rol ${rol.nombre}`,
      accion: 'Eliminar',
    });
    if (!respuesta) return;
    await this.envio.ejecutar(async () => {
      await this.api.delete(`/roles/${rol.id}`);
      await this.cargar();
    }, 'Rol eliminado.');
  }
}
