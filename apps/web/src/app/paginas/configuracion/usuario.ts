import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoService, type Operacion } from '../../nucleo/acceso.service';
import { Api, falloDe } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { SesionService } from '../../sesion/sesion.service';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { Actividad } from './actividad';
import { DatosPersonales } from './datos-personales';
import type { Opcion, Usuario } from './usuarios';

interface Accion {
  ruta: string;
  texto: string;
  permiso: Operacion;
}

/** Datos, roles, estado, sesiones y actividad de un usuario (HU-008 a HU-011 y HU-073). */
@Component({
  selector: 'app-usuario',
  imports: [FormsModule, RouterLink, Campo, Mensajes, Actividad, DatosPersonales],
  template: `
    <p><a routerLink="/configuracion/usuarios">Volver a usuarios</a></p>
    <app-mensajes [envio]="envio" />

    @if (usuario(); as actual) {
      <h1 class="titulo mt-2">{{ actual.nombres }} {{ actual.apellidos }}</h1>
      <p class="mt-1 break-words">
        {{ actual.correo }} · {{ actual.estado }}
        @if (actual.bloqueadoTemporalmente) {
          · Bloqueo temporal por intentos fallidos
        }
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        @for (accion of acciones(actual); track accion.ruta) {
          <button type="button" class="boton-secundario" (click)="aplicar(accion)">
            {{ accion.texto }}
          </button>
        }
      </div>

      @if (pendientes().length > 0) {
        <section class="mt-4 rounded-lg border border-amber-600 bg-amber-50 p-3">
          <h2 class="font-semibold">Pendientes a su cargo</h2>
          <ul class="list-disc pl-5">
            @for (pendiente of pendientes(); track $index) {
              <li class="break-words">{{ pendiente }}</li>
            }
          </ul>
          @if (acceso.tiene('solicitudes')) {
            <p class="mt-2">
              <a routerLink="/solicitudes" [queryParams]="{ pendienteDe: actual.id }">
                Ver sus aprobaciones pendientes para reasignarlas
              </a>
            </p>
          }
        </section>
      }

      @if (!actual.anonimizado) {
        <section class="tarjeta mt-4" aria-labelledby="t-datos">
          <h2 id="t-datos" class="text-lg font-semibold">Datos</h2>
          <app-mensajes [envio]="datos" />
          <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
            <app-campo etiqueta="Nombres" [obligatorio]="true" [error]="datos.errorDe('nombres')">
              <input class="campo" name="nombres" maxlength="150" [(ngModel)]="nombres" />
            </app-campo>
            <app-campo
              etiqueta="Apellidos"
              [obligatorio]="true"
              [error]="datos.errorDe('apellidos')"
            >
              <input class="campo" name="apellidos" maxlength="150" [(ngModel)]="apellidos" />
            </app-campo>
            <app-campo etiqueta="Área" [error]="datos.errorDe('areaId')">
              <select class="campo" name="area" [(ngModel)]="areaId">
                <option [ngValue]="null">Sin área</option>
                @for (area of areas(); track area.id) {
                  <option [ngValue]="area.id">{{ area.nombre }}</option>
                }
              </select>
            </app-campo>
            <app-campo etiqueta="Cargo" [error]="datos.errorDe('cargoId')">
              <select class="campo" name="cargo" [(ngModel)]="cargoId">
                <option [ngValue]="null">Sin cargo</option>
                @for (cargo of cargos(); track cargo.id) {
                  <option [ngValue]="cargo.id">{{ cargo.nombre }}</option>
                }
              </select>
            </app-campo>
            @if (acceso.puede('configuracion', 'editar')) {
              <div>
                <button type="submit" class="boton-primario" [disabled]="datos.ocupado()">
                  Guardar datos
                </button>
              </div>
            }
          </form>
        </section>

        <section class="tarjeta mt-4" aria-labelledby="t-roles">
          <h2 id="t-roles" class="text-lg font-semibold">Roles</h2>
          <app-mensajes [envio]="envioRoles" />
          <form class="mt-3" (ngSubmit)="guardarRoles()">
            <ul class="grid gap-2 sm:grid-cols-2">
              @for (rol of roles(); track rol.id) {
                <li>
                  <label class="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-5"
                      [name]="rol.id"
                      [ngModel]="elegidos.has(rol.id)"
                      (ngModelChange)="marcar(rol.id, $event)"
                    />
                    {{ rol.nombre }}
                  </label>
                </li>
              }
            </ul>
            @if (acceso.puede('configuracion', 'editar')) {
              <button type="submit" class="boton-primario mt-3" [disabled]="envioRoles.ocupado()">
                Guardar roles
              </button>
            }
          </form>
        </section>
      }

      @if (acceso.puede('configuracion', 'eliminar') && actual.id !== propioId()) {
        <section class="tarjeta mt-4" aria-labelledby="t-personales">
          <app-datos-personales
            [usuarioId]="actual.id"
            [inactivo]="actual.estado === 'Inactivo'"
            [anonimizado]="actual.anonimizado"
            (suprimidos)="recargar()"
          />
        </section>
      }

      @if (acceso.puede('auditoria')) {
        <section class="tarjeta mt-4" aria-labelledby="t-actividad">
          <app-actividad [usuarioId]="actual.id" />
        </section>
      }
    }
  `,
})
export class UsuarioDetalle {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);
  protected readonly acceso = inject(AccesoService);
  private readonly ruta = `/usuarios/${inject(ActivatedRoute).snapshot.params['id']}`;

  protected readonly envio = new Envio();
  protected readonly datos = new Envio();
  protected readonly envioRoles = new Envio();
  protected readonly usuario = signal<Usuario | null>(null);
  protected readonly areas = signal<Opcion[]>([]);
  protected readonly cargos = signal<Opcion[]>([]);
  protected readonly roles = signal<Opcion[]>([]);
  protected readonly pendientes = signal<string[]>([]);
  protected nombres = '';
  protected apellidos = '';
  protected areaId: string | null = null;
  protected cargoId: string | null = null;
  protected elegidos = new Set<string>();

  constructor() {
    void this.envio.ejecutar(async () => {
      const [areas, cargos, roles] = await Promise.all([
        this.api.get<Opcion[]>('/areas'),
        this.api.get<Opcion[]>('/cargos'),
        this.api.get<Opcion[]>('/roles'),
      ]);
      this.areas.set(areas);
      this.cargos.set(cargos);
      this.roles.set(roles);
      await this.cargar();
    });
  }

  private async cargar(): Promise<void> {
    const [usuario, pendientes] = await Promise.all([
      this.api.get<Usuario>(this.ruta),
      this.api.get<string[]>(`${this.ruta}/pendientes`),
    ]);
    this.nombres = usuario.nombres;
    this.apellidos = usuario.apellidos;
    this.areaId = usuario.areaId;
    this.cargoId = usuario.cargoId;
    this.elegidos = new Set(usuario.roles.map((r) => r.id));
    this.usuario.set(usuario);
    this.pendientes.set(pendientes);
  }

  protected propioId(): string | undefined {
    return this.sesion.sesion()?.usuario.id;
  }

  protected async recargar(): Promise<void> {
    await this.envio.ejecutar(() => this.cargar());
  }

  protected acciones(usuario: Usuario): Accion[] {
    if (usuario.anonimizado) return [];
    const propia = usuario.id === this.propioId();
    const lista: (Accion | false)[] = [
      usuario.estado === 'Invitado' && {
        ruta: 'reenviar-invitacion',
        texto: 'Reenviar invitación',
        permiso: 'editar',
      },
      usuario.estado === 'Invitado' && {
        ruta: 'anular-invitacion',
        texto: 'Anular invitación',
        permiso: 'eliminar',
      },
      !propia &&
        (usuario.estado === 'Activo' || usuario.estado === 'Bloqueado') && {
          ruta: 'desactivar',
          texto: 'Desactivar',
          permiso: 'eliminar',
        },
      !propia &&
        usuario.estado === 'Activo' && { ruta: 'bloquear', texto: 'Bloquear', permiso: 'editar' },
      usuario.estado === 'Inactivo' && { ruta: 'reactivar', texto: 'Reactivar', permiso: 'editar' },
      (usuario.estado === 'Bloqueado' || usuario.bloqueadoTemporalmente) && {
        ruta: 'desbloquear',
        texto: 'Desbloquear',
        permiso: 'editar',
      },
      usuario.estado === 'Activo' && {
        ruta: 'revocar-sesiones',
        texto: 'Cerrar sus sesiones',
        permiso: 'editar',
      },
      usuario.mfaActivo && {
        ruta: 'restablecer-mfa',
        texto: 'Restablecer segundo factor',
        permiso: 'editar',
      },
    ];
    return lista.filter((a): a is Accion => !!a && this.acceso.puede('configuracion', a.permiso));
  }

  protected async aplicar(accion: Accion): Promise<void> {
    const baja = accion.ruta === 'desactivar' || accion.ruta === 'bloquear';
    let cuerpo: object = {};
    if (accion.ruta !== 'reenviar-invitacion') {
      const respuesta = await this.confirmacion.pedir({
        titulo: accion.texto,
        accion: accion.texto,
        ...(accion.ruta === 'restablecer-mfa'
          ? { motivo: { etiqueta: 'Motivo y cómo verificó su identidad', obligatorio: true } }
          : {}),
      });
      if (!respuesta) return;
      if (accion.ruta === 'restablecer-mfa') cuerpo = { motivo: respuesta.motivo };
    }
    const hecho = await this.envio.ejecutar(async () => {
      await this.api.post(`${this.ruta}/${accion.ruta}`, cuerpo);
      await this.cargar();
    }, 'Listo.');

    // Con pendientes, la baja solo procede como urgente y con motivo (HU-011).
    if (!hecho && baja && this.envio.fallo()?.estado === 409) await this.urgente(accion);
  }

  private async urgente(accion: Accion): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: `${accion.texto} de forma urgente`,
      texto: `${this.envio.fallo()?.mensaje ?? ''} Quedará una alerta con lo pendiente.`,
      accion: accion.texto,
      motivo: { etiqueta: 'Motivo de la baja urgente', obligatorio: true },
    });
    if (!respuesta) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(`${this.ruta}/${accion.ruta}`, {
        urgente: true,
        motivo: respuesta.motivo,
      });
      await this.cargar();
    }, 'Listo. Revise las alertas de la organización.');
  }

  protected marcar(id: string, marcado: boolean): void {
    if (marcado) this.elegidos.add(id);
    else this.elegidos.delete(id);
  }

  protected async guardar(): Promise<void> {
    await this.datos.ejecutar(async () => {
      await this.api.put(this.ruta, {
        nombres: this.nombres,
        apellidos: this.apellidos,
        areaId: this.areaId,
        cargoId: this.cargoId,
        version: this.usuario()?.version,
      });
      await this.cargar();
    }, 'Datos guardados.');
  }

  protected async guardarRoles(): Promise<void> {
    await this.envioRoles.ejecutar(async () => {
      try {
        await this.api.put(`${this.ruta}/roles`, { rolIds: [...this.elegidos] });
      } catch (error) {
        // La selección rechazada se descarta para mostrar lo vigente.
        if (falloDe(error).estado === 403) await this.cargar();
        throw error;
      }
      await this.cargar();
    }, 'Roles actualizados.');
  }
}
