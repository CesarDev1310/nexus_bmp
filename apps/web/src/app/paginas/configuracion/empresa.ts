import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';
import { Mensajes } from '../../ui/mensajes';

export interface Persona {
  id: string;
  nombres: string;
  apellidos: string;
  estado: string;
}

/** Parámetros generales y logotipo (HU-006). Los datos legales los edita la plataforma. */
@Component({
  selector: 'app-configuracion-empresa',
  imports: [FormsModule, RouterLink, Campo, Mensajes],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Empresa</h1>

    @if (acceso.empresa(); as empresa) {
      <dl class="tarjeta mt-4 grid gap-2 break-words sm:grid-cols-2">
        <div>
          <dt class="text-sm text-slate-600">Razón social</dt>
          <dd>{{ empresa.razonSocial }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Identificador tributario</dt>
          <dd>{{ empresa.identificadorTributario }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Moneda base</dt>
          <dd>{{ empresa.moneda }}</dd>
        </div>
        <div>
          <dt class="text-sm text-slate-600">Dirección</dt>
          <dd>{{ empresa.direccion || '—' }}</dd>
        </div>
      </dl>

      <section class="tarjeta mt-4" aria-labelledby="t-parametros">
        <h2 id="t-parametros" class="text-lg font-semibold">Parámetros</h2>
        <app-mensajes [envio]="envio" />
        <form class="mt-3 grid gap-4 sm:grid-cols-2" (ngSubmit)="guardar()" novalidate>
          <app-campo etiqueta="Formato de fecha" [error]="envio.errorDe('formatoFecha')">
            <select class="campo" name="formato" [(ngModel)]="formatoFecha">
              <option value="DD/MM/YYYY">DD/MM/AAAA</option>
              <option value="YYYY-MM-DD">AAAA-MM-DD</option>
              <option value="MM/DD/YYYY">MM/DD/AAAA</option>
            </select>
          </app-campo>
          <app-campo etiqueta="Zona horaria" [error]="envio.errorDe('zonaHoraria')">
            <input class="campo" name="zona" maxlength="64" [(ngModel)]="zonaHoraria" />
          </app-campo>
          <app-campo
            etiqueta="Prefijo de las solicitudes"
            ayuda="Cambiarlo no renumera las existentes."
            [error]="envio.errorDe('prefijoSolicitud')"
          >
            <input class="campo" name="prefijo" maxlength="20" [(ngModel)]="prefijoSolicitud" />
          </app-campo>
          @if (acceso.tiene('compras')) {
            <app-campo
              etiqueta="Prefijo de las órdenes de compra"
              ayuda="Cambiarlo no renumera las existentes."
              [error]="envio.errorDe('prefijoOrden')"
            >
              <input class="campo" name="prefijoOrden" maxlength="20" [(ngModel)]="prefijoOrden" />
            </app-campo>
            <app-campo
              etiqueta="Tolerancia de las órdenes (%)"
              ayuda="Cuánto pueden superar lo aprobado."
              [error]="envio.errorDe('toleranciaOrdenes')"
            >
              <input
                class="campo"
                name="toleranciaOrdenes"
                inputmode="decimal"
                maxlength="6"
                [(ngModel)]="toleranciaOrdenes"
              />
            </app-campo>
          }
          <app-campo
            etiqueta="Aprobador de respaldo"
            ayuda="Decide cuando la jerarquía no encuentra a nadie."
            [error]="envio.errorDe('aprobadorRespaldoId')"
          >
            <select class="campo" name="respaldo" [(ngModel)]="aprobadorRespaldoId">
              <option [ngValue]="null">Sin respaldo</option>
              @for (persona of personas(); track persona.id) {
                <option [ngValue]="persona.id">
                  {{ persona.nombres }} {{ persona.apellidos }}
                </option>
              }
            </select>
          </app-campo>
          @if (acceso.puede('configuracion', 'editar')) {
            <div>
              <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
                Guardar parámetros
              </button>
            </div>
          }
        </form>
      </section>

      <section class="tarjeta mt-4" aria-labelledby="t-logo">
        <h2 id="t-logo" class="text-lg font-semibold">Logotipo</h2>
        <app-mensajes [envio]="envioLogo" />
        @if (logo(); as url) {
          <img class="mt-3 max-h-24 max-w-full" [src]="url" alt="Logotipo actual" />
        }
        @if (acceso.puede('configuracion', 'editar')) {
          <app-campo class="mt-3" etiqueta="Nuevo logotipo" ayuda="PNG o JPEG de hasta 1 MB.">
            <input
              class="campo"
              type="file"
              accept="image/png,image/jpeg"
              (change)="subir($event)"
            />
          </app-campo>
        }
      </section>
    }
  `,
})
export class ConfiguracionEmpresa {
  private readonly api = inject(Api);
  protected readonly acceso = inject(AccesoService);

  protected readonly envio = new Envio();
  protected readonly envioLogo = new Envio();
  protected readonly personas = signal<Persona[]>([]);
  protected readonly logo = signal<string | null>(null);
  protected formatoFecha = 'DD/MM/YYYY';
  protected zonaHoraria = '';
  protected prefijoSolicitud = '';
  protected prefijoOrden = '';
  protected toleranciaOrdenes = '';
  protected aprobadorRespaldoId: string | null = null;

  constructor() {
    void this.envio.ejecutar(async () => {
      this.personas.set(await this.api.todos<Persona>('/usuarios', { estado: 'Activo' }));
      await this.cargar();
    });
    inject(DestroyRef).onDestroy(() => this.soltarLogo());
  }

  private async cargar(): Promise<void> {
    await this.acceso.recargar();
    const empresa = this.acceso.empresa();
    if (!empresa) return;
    this.formatoFecha = empresa.formatoFecha;
    this.zonaHoraria = empresa.zonaHoraria;
    this.prefijoSolicitud = empresa.prefijoSolicitud;
    this.prefijoOrden = empresa.prefijoOrden;
    this.toleranciaOrdenes = empresa.toleranciaOrdenes;
    this.aprobadorRespaldoId = empresa.aprobadorRespaldoId;
    if (empresa.tieneLogo) {
      const { contenido } = await this.api.archivo('/empresa/logo');
      this.soltarLogo();
      this.logo.set(URL.createObjectURL(contenido));
    }
  }

  private soltarLogo(): void {
    const url = this.logo();
    if (url) URL.revokeObjectURL(url);
  }

  protected async guardar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.put('/empresa/parametros', {
        version: this.acceso.empresa()?.version,
        formatoFecha: this.formatoFecha,
        zonaHoraria: this.zonaHoraria,
        idioma: 'es-PE',
        prefijoSolicitud: this.prefijoSolicitud,
        prefijoOrden: this.prefijoOrden,
        toleranciaOrdenes: String(this.toleranciaOrdenes),
        aprobadorRespaldoId: this.aprobadorRespaldoId,
      });
      await this.cargar();
    }, 'Parámetros guardados.');
  }

  protected async subir(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    if (!archivo) return;
    const formulario = new FormData();
    formulario.set('archivo', archivo);
    await this.envioLogo.ejecutar(async () => {
      await this.api.put('/empresa/logo', formulario);
      await this.cargar();
    }, 'Logotipo actualizado.');
    entrada.value = '';
  }
}
