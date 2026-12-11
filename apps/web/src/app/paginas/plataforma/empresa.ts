import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { Empresa, Modulo } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { NOMBRE_MODULO } from '../../nucleo/modulos';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';
import { CamposEmpresa, type DatosEmpresa, empresaVacia, soloDatos } from './datos-empresa';
import { Paquetes } from './paquetes';
import { Suscripciones } from './suscripcion';

interface EstadoModulo {
  modulo: Modulo;
  habilitado: boolean;
  procesosAbiertos: number;
}

interface Administrador {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
  estado: string;
  mfaActivo: boolean;
}

const ACCIONES: Record<Empresa['estado'], { estado: Empresa['estado']; texto: string }[]> = {
  Activa: [
    { estado: 'Suspendida', texto: 'Suspender' },
    { estado: 'Desactivada', texto: 'Desactivar' },
  ],
  Suspendida: [
    { estado: 'Activa', texto: 'Reactivar' },
    { estado: 'Desactivada', texto: 'Desactivar' },
  ],
  Desactivada: [{ estado: 'Activa', texto: 'Reactivar' }],
};

/** Datos, estado, módulos y administradores de una empresa (HU-003, HU-004 y HU-006). */
@Component({
  selector: 'app-empresa-plataforma',
  imports: [FormsModule, RouterLink, Campo, Mensajes, CamposEmpresa, Suscripciones, Paquetes],
  template: `
    <p><a routerLink="/plataforma/empresas">Volver a empresas</a></p>
    <app-mensajes [envio]="envio" />

    @if (empresa(); as actual) {
      <h1 class="titulo mt-2">{{ actual.razonSocial }}</h1>
      <p class="mt-1">
        Estado: <strong>{{ actual.estado }}</strong>
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        @for (accion of acciones[actual.estado]; track accion.estado) {
          <button type="button" class="boton-secundario" (click)="cambiarEstado(accion)">
            {{ accion.texto }}
          </button>
        }
      </div>

      <section class="tarjeta mt-4" aria-labelledby="t-suscripcion">
        <app-suscripcion [empresaId]="id" />
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-datos">
        <h2 id="t-datos" class="text-lg font-semibold">Datos</h2>
        <app-mensajes [envio]="edicion" />
        <form class="mt-3" (ngSubmit)="guardar()" novalidate>
          <app-datos-empresa [datos]="datos" [envio]="edicion" />
          <button type="submit" class="boton-primario mt-4" [disabled]="edicion.ocupado()">
            Guardar datos
          </button>
        </form>
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-modulos">
        <h2 id="t-modulos" class="text-lg font-semibold">Módulos</h2>
        <app-mensajes [envio]="envioModulos" />
        <form class="mt-3" (ngSubmit)="guardarModulos()">
          <ul class="grid gap-2 sm:grid-cols-2">
            @for (item of modulos(); track item.modulo) {
              <li>
                <label class="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    class="size-6"
                    [name]="item.modulo"
                    [disabled]="item.modulo === 'configuracion'"
                    [(ngModel)]="item.habilitado"
                  />
                  <span>
                    {{ nombre[item.modulo] }}
                    @if (item.procesosAbiertos > 0) {
                      <span class="text-sm text-slate-600">
                        ({{ item.procesosAbiertos }}
                        {{ item.procesosAbiertos === 1 ? 'proceso abierto' : 'procesos abiertos' }})
                      </span>
                    }
                  </span>
                </label>
              </li>
            }
          </ul>
          <button type="submit" class="boton-primario mt-3" [disabled]="envioModulos.ocupado()">
            Guardar módulos
          </button>
        </form>
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-admins">
        <h2 id="t-admins" class="text-lg font-semibold">Administradores</h2>
        <app-mensajes [envio]="envioAdmins" />
        <ul class="mt-3 divide-y divide-slate-200">
          @for (admin of administradores(); track admin.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2">
              <span class="min-w-0 break-words">
                {{ admin.nombres }} {{ admin.apellidos }} · {{ admin.correo }} · {{ admin.estado }}
              </span>
              <span class="flex flex-wrap gap-2">
                @if (admin.estado === 'Invitado') {
                  <button type="button" class="boton-secundario" (click)="reenviar(admin)">
                    Reenviar invitación
                  </button>
                }
                @if (admin.mfaActivo) {
                  <button type="button" class="boton-secundario" (click)="restablecerMfa(admin)">
                    Restablecer segundo factor
                  </button>
                }
              </span>
            </li>
          } @empty {
            <li class="py-2">Todavía no tiene administradores.</li>
          }
        </ul>
        @if (sinAdministradorActivo()) {
          <h3 class="mt-4 font-semibold">Invitar administrador</h3>
          <p class="text-sm text-slate-600">Disponible mientras no haya un administrador activo.</p>
          <form class="mt-2 grid gap-4 sm:grid-cols-3" (ngSubmit)="invitar()" novalidate>
            <app-campo etiqueta="Nombres" [error]="envioAdmins.errorDe('nombres')">
              <input class="campo" name="nombres" maxlength="150" [(ngModel)]="nuevo.nombres" />
            </app-campo>
            <app-campo etiqueta="Apellidos" [error]="envioAdmins.errorDe('apellidos')">
              <input class="campo" name="apellidos" maxlength="150" [(ngModel)]="nuevo.apellidos" />
            </app-campo>
            <app-campo etiqueta="Correo" [error]="envioAdmins.errorDe('correo')">
              <input
                class="campo"
                type="email"
                name="correo"
                maxlength="254"
                [(ngModel)]="nuevo.correo"
              />
            </app-campo>
            <div>
              <button type="submit" class="boton-primario" [disabled]="envioAdmins.ocupado()">
                Enviar invitación
              </button>
            </div>
          </form>
        }
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-paquetes">
        <app-paquetes [empresaId]="id" />
      </section>
    }
  `,
})
export class EmpresaPlataforma {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly id = String(inject(ActivatedRoute).snapshot.params['id']);
  private readonly ruta = `/plataforma/empresas/${this.id}`;

  protected readonly nombre = NOMBRE_MODULO;
  protected readonly acciones = ACCIONES;
  protected readonly envio = new Envio();
  protected readonly edicion = new Envio();
  protected readonly envioModulos = new Envio();
  protected readonly envioAdmins = new Envio();
  protected readonly empresa = signal<Empresa | null>(null);
  protected readonly modulos = signal<EstadoModulo[]>([]);
  protected readonly administradores = signal<Administrador[]>([]);
  /** Con un administrador activo, las altas las hace la propia empresa. */
  protected readonly sinAdministradorActivo = computed(
    () => !this.administradores().some((a) => a.estado === 'Activo'),
  );
  protected datos: DatosEmpresa = empresaVacia();
  protected nuevo = { nombres: '', apellidos: '', correo: '' };

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    const [empresa, modulos, administradores] = await Promise.all([
      this.api.get<Empresa>(this.ruta),
      this.api.get<EstadoModulo[]>(`${this.ruta}/modulos`),
      this.api.get<Administrador[]>(`${this.ruta}/administradores`),
    ]);
    this.datos = soloDatos(empresa);
    this.empresa.set(empresa);
    this.modulos.set(modulos);
    this.administradores.set(administradores);
  }

  protected async cambiarEstado(accion: {
    estado: Empresa['estado'];
    texto: string;
  }): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: `${accion.texto} la empresa`,
      accion: accion.texto,
      motivo: { etiqueta: 'Motivo', obligatorio: true },
    });
    if (!respuesta) return;
    await this.envio.ejecutar(async () => {
      await this.api.post(`${this.ruta}/estado`, {
        estado: accion.estado,
        motivo: respuesta.motivo,
      });
      await this.cargar();
    }, 'Estado actualizado.');
  }

  protected async guardar(): Promise<void> {
    await this.edicion.ejecutar(async () => {
      await this.api.put(this.ruta, { ...this.datos, version: this.empresa()?.version });
      await this.cargar();
    }, 'Datos guardados.');
  }

  protected async guardarModulos(): Promise<void> {
    await this.envioModulos.ejecutar(async () => {
      await this.api.put(`${this.ruta}/modulos`, {
        modulos: this.modulos()
          .filter((m) => m.habilitado)
          .map((m) => m.modulo),
      });
      await this.cargar();
    }, 'Módulos actualizados.');
  }

  protected async invitar(): Promise<void> {
    await this.envioAdmins.ejecutar(async () => {
      await this.api.post(`${this.ruta}/administradores`, this.nuevo);
      this.nuevo = { nombres: '', apellidos: '', correo: '' };
      await this.cargar();
    }, 'Invitación enviada.');
  }

  protected async reenviar(admin: Administrador): Promise<void> {
    await this.envioAdmins.ejecutar(
      () => this.api.post(`${this.ruta}/administradores/${admin.id}/reenviar-invitacion`),
      'Invitación reenviada.',
    );
  }

  protected async restablecerMfa(admin: Administrador): Promise<void> {
    const respuesta = await this.confirmacion.pedir({
      titulo: 'Restablecer segundo factor',
      texto: `${admin.nombres} ${admin.apellidos} deberá configurarlo de nuevo.`,
      accion: 'Restablecer',
      motivo: { etiqueta: 'Motivo y cómo verificó su identidad', obligatorio: true },
    });
    if (!respuesta) return;
    await this.envioAdmins.ejecutar(async () => {
      await this.api.post(`${this.ruta}/administradores/${admin.id}/restablecer-mfa`, {
        motivo: respuesta.motivo,
      });
      await this.cargar();
    }, 'Segundo factor restablecido.');
  }
}
