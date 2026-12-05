import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Mensajes } from '../../ui/mensajes';

interface Aviso {
  id: string;
  empresaId: string | null;
  titulo: string;
  creada: string;
  leidaEn: string | null;
}

/** Avisos para los Superadministradores, como las suscripciones por vencer (HU-007 CA3). */
@Component({
  selector: 'app-avisos-plataforma',
  imports: [RouterLink, Mensajes, FechaPipe],
  template: `
    <h1 class="titulo">Avisos</h1>
    <app-mensajes [envio]="envio" />
    @if (avisos(); as lista) {
      @if (lista.length === 0) {
        <p class="tarjeta mt-4">No hay avisos.</p>
      } @else {
        <button type="button" class="boton-secundario mt-3" (click)="marcar()">
          Marcar todos como leídos
        </button>
        <ul class="tarjeta mt-3 divide-y divide-slate-200">
          @for (aviso of lista; track aviso.id) {
            <li class="py-2 break-words" [class.font-semibold]="!aviso.leidaEn">
              @if (aviso.empresaId) {
                <a [routerLink]="['/plataforma/empresas', aviso.empresaId]">{{ aviso.titulo }}</a>
              } @else {
                {{ aviso.titulo }}
              }
              <span class="block text-sm font-normal text-slate-600">
                {{ aviso.creada | fecha }}{{ aviso.leidaEn ? '' : ' · Sin leer' }}
              </span>
            </li>
          }
        </ul>
      }
    }
  `,
})
export class AvisosPlataforma {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly avisos = signal<Aviso[] | null>(null);

  constructor() {
    void this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.avisos.set(await this.api.get<Aviso[]>('/plataforma/avisos'));
  }

  protected async marcar(): Promise<void> {
    await this.envio.ejecutar(async () => {
      await this.api.post('/plataforma/avisos/leidos');
      await this.cargar();
    });
  }
}
