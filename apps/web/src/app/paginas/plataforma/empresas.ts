import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';
import { CamposEmpresa, empresaVacia } from './datos-empresa';

interface Elemento {
  id: string;
  razonSocial: string;
  identificadorTributario: string;
  estado: string;
}

/** Empresas de la plataforma (HU-003 y HU-004). */
@Component({
  selector: 'app-empresas',
  imports: [FormsModule, RouterLink, Mensajes, Paginador, CamposEmpresa],
  template: `
    <h1 class="titulo">Empresas</h1>
    <app-mensajes [envio]="envio" />

    <form class="mt-4 flex flex-wrap gap-2" role="search" (ngSubmit)="cargar(1)">
      <label class="sr-only" for="buscar">Buscar empresa</label>
      <input
        id="buscar"
        class="campo max-w-sm"
        name="buscar"
        placeholder="Buscar"
        [(ngModel)]="buscar"
      />
      <button type="submit" class="boton-secundario">Buscar</button>
      <button
        type="button"
        class="boton-primario"
        [attr.aria-expanded]="creando()"
        (click)="creando.set(!creando())"
      >
        Nueva empresa
      </button>
    </form>

    @if (creando()) {
      <section class="tarjeta mt-4" aria-labelledby="t-nueva">
        <h2 id="t-nueva" class="text-lg font-semibold">Nueva empresa</h2>
        <app-mensajes [envio]="alta" />
        <form class="mt-3" (ngSubmit)="crear()" novalidate>
          <app-datos-empresa [datos]="nueva" [envio]="alta" />
          <button type="submit" class="boton-primario mt-4" [disabled]="alta.ocupado()">
            Registrar empresa
          </button>
        </form>
      </section>
    }

    @if (lista(); as datos) {
      @if (datos.total === 0) {
        <p class="tarjeta mt-4">No hay empresas.</p>
      } @else {
        <div class="tarjeta mt-4 overflow-x-auto">
          <table class="tabla">
            <caption class="sr-only">
              Empresas registradas
            </caption>
            <thead>
              <tr>
                <th scope="col">Razón social</th>
                <th scope="col">Identificador</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              @for (empresa of datos.elementos; track empresa.id) {
                <tr>
                  <td>
                    <a [routerLink]="empresa.id">{{ empresa.razonSocial }}</a>
                  </td>
                  <td>{{ empresa.identificadorTributario }}</td>
                  <td>{{ empresa.estado }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-paginador [pagina]="datos.pagina" [total]="datos.total" (cambiar)="cargar($event)" />
      }
    }
  `,
})
export class Empresas {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected readonly envio = new Envio();
  protected readonly alta = new Envio();
  protected readonly lista = signal<Pagina<Elemento> | null>(null);
  protected readonly creando = signal(false);
  protected buscar = '';
  protected nueva = empresaVacia();

  constructor() {
    void this.cargar(1);
  }

  protected async cargar(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () =>
      this.lista.set(
        await this.api.get<Pagina<Elemento>>('/plataforma/empresas', {
          pagina,
          buscar: this.buscar.trim(),
        }),
      ),
    );
  }

  protected async crear(): Promise<void> {
    await this.alta.ejecutar(async () => {
      const { id } = await this.api.post<{ id: string }>('/plataforma/empresas', this.nueva);
      await this.router.navigate(['/plataforma/empresas', id]);
    });
  }
}
