import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

export interface Usuario {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
  estado: 'Invitado' | 'Activo' | 'Inactivo' | 'Bloqueado';
  bloqueadoTemporalmente: boolean;
  areaId: string | null;
  cargoId: string | null;
  roles: { id: string; nombre: string; clave: string | null }[];
  mfaActivo: boolean;
  /** Sus datos personales se suprimieron (HU-073). */
  anonimizado: boolean;
  version: number;
}

export interface Opcion {
  id: string;
  nombre: string;
}

interface Alerta {
  id: string;
  pendientes: string[];
  motivo: string | null;
  fechaCreacion: string;
  resueltaEn: string | null;
}

const invitacion = () => ({
  nombres: '',
  apellidos: '',
  correo: '',
  areaId: null as string | null,
  cargoId: null as string | null,
});

/** Usuarios de la empresa e invitaciones (HU-008 y HU-011). */
@Component({
  selector: 'app-usuarios',
  imports: [FormsModule, RouterLink, FechaPipe, Campo, Mensajes, Paginador],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Usuarios</h1>
    <app-mensajes [envio]="envio" />

    @for (alerta of alertas(); track alerta.id) {
      <section class="mt-4 rounded-lg border border-amber-600 bg-amber-50 p-3">
        <p class="font-semibold">
          Baja urgente con pendientes ({{ alerta.fechaCreacion | fecha }})
        </p>
        <ul class="list-disc pl-5">
          @for (pendiente of alerta.pendientes; track $index) {
            <li class="break-words">{{ pendiente }}</li>
          }
        </ul>
        @if (acceso.puede('configuracion', 'editar')) {
          <button type="button" class="boton-secundario mt-2" (click)="resolver(alerta.id)">
            Marcar como resuelta
          </button>
        }
      </section>
    }

    <form class="mt-4 flex flex-wrap gap-2" role="search" (ngSubmit)="cargar(1)">
      <label class="sr-only" for="buscar">Buscar usuario</label>
      <input
        id="buscar"
        class="campo max-w-sm"
        name="buscar"
        placeholder="Buscar"
        [(ngModel)]="buscar"
      />
      <label class="sr-only" for="estado">Estado</label>
      <select id="estado" class="campo max-w-48" name="estado" [(ngModel)]="estado">
        <option value="">Todos los estados</option>
        @for (valor of estados; track valor) {
          <option [value]="valor">{{ valor }}</option>
        }
      </select>
      <button type="submit" class="boton-secundario">Buscar</button>
    </form>

    @if (lista(); as datos) {
      <div class="tarjeta mt-4 overflow-x-auto">
        <table class="tabla">
          <caption class="sr-only">
            Usuarios de la empresa
          </caption>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Correo</th>
              <th scope="col">Estado</th>
              <th scope="col">Roles</th>
            </tr>
          </thead>
          <tbody>
            @for (usuario of datos.elementos; track usuario.id) {
              <tr>
                <td>
                  <a [routerLink]="usuario.id">{{ usuario.nombres }} {{ usuario.apellidos }}</a>
                </td>
                <td class="break-all">{{ usuario.correo }}</td>
                <td>{{ usuario.estado }}</td>
                <td>{{ nombresDeRoles(usuario) }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4">No hay usuarios con ese criterio.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
    }

    @if (acceso.puede('configuracion', 'crear')) {
      <section class="tarjeta mt-4" aria-labelledby="t-invitar">
        <h2 id="t-invitar" class="text-lg font-semibold">Invitar usuario</h2>
        <app-mensajes [envio]="alta" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="invitar()" novalidate>
          <app-campo etiqueta="Nombres" [obligatorio]="true" [error]="alta.errorDe('nombres')">
            <input class="campo" name="nombres" maxlength="150" [(ngModel)]="nuevo.nombres" />
          </app-campo>
          <app-campo etiqueta="Apellidos" [obligatorio]="true" [error]="alta.errorDe('apellidos')">
            <input class="campo" name="apellidos" maxlength="150" [(ngModel)]="nuevo.apellidos" />
          </app-campo>
          <app-campo etiqueta="Correo" [obligatorio]="true" [error]="alta.errorDe('correo')">
            <input
              class="campo"
              type="email"
              name="correo"
              maxlength="254"
              [(ngModel)]="nuevo.correo"
            />
          </app-campo>
          <app-campo etiqueta="Área" [error]="alta.errorDe('areaId')">
            <select class="campo" name="area" [(ngModel)]="nuevo.areaId">
              <option [ngValue]="null">Sin área</option>
              @for (area of areas(); track area.id) {
                <option [ngValue]="area.id">{{ area.nombre }}</option>
              }
            </select>
          </app-campo>
          <app-campo etiqueta="Cargo" [error]="alta.errorDe('cargoId')">
            <select class="campo" name="cargo" [(ngModel)]="nuevo.cargoId">
              <option [ngValue]="null">Sin cargo</option>
              @for (cargo of cargos(); track cargo.id) {
                <option [ngValue]="cargo.id">{{ cargo.nombre }}</option>
              }
            </select>
          </app-campo>
          <div class="self-end">
            <button type="submit" class="boton-primario" [disabled]="alta.ocupado()">
              Enviar invitación
            </button>
          </div>
        </form>
      </section>
    }
  `,
})
export class Usuarios {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly estados = ['Invitado', 'Activo', 'Inactivo', 'Bloqueado'];
  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Usuario> | null>(null);
  protected readonly areas = signal<Opcion[]>([]);
  protected readonly cargos = signal<Opcion[]>([]);
  protected readonly alertas = signal<Alerta[]>([]);
  protected buscar = '';
  protected estado = '';
  protected nuevo = invitacion();

  constructor() {
    void this.cargar(1);
    void this.envio.ejecutar(async () => {
      const [areas, cargos] = await Promise.all([
        this.api.get<Opcion[]>('/areas'),
        this.api.get<Opcion[]>('/cargos'),
      ]);
      this.areas.set(areas);
      this.cargos.set(cargos);
      await this.cargarAlertas();
    });
  }

  private async cargarAlertas(): Promise<void> {
    const alertas = await this.api.get<Alerta[]>('/alertas-organizacion');
    this.alertas.set(alertas.filter((a) => !a.resueltaEn));
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<Usuario>>('/usuarios', {
          pagina,
          buscar: this.buscar.trim(),
          estado: this.estado,
        }),
      ),
    );
  }

  protected nombresDeRoles(usuario: Usuario): string {
    return usuario.roles.map((r) => r.nombre).join(', ');
  }

  protected async resolver(id: string): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post(`/alertas-organizacion/${id}/resolver`);
      await this.cargarAlertas();
    });
  }

  protected async invitar(): Promise<void> {
    const enviada = await this.alta.ejecutar(async () => {
      await this.api.post('/usuarios', this.nuevo);
      this.nuevo = invitacion();
    }, 'Invitación enviada.');
    if (enviada) await this.cargar(1);
  }
}
