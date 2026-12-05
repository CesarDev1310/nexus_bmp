import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Modulo } from '../../nucleo/acceso.service';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { NOMBRE_MODULO } from '../../nucleo/modulos';
import { tamanoLegible } from '../../nucleo/tamano';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

interface ConsumoEmpresa {
  empresaId: string;
  nombre: string;
  estado: string;
  plan: string | null;
  maxUsuarios: number | null;
  maxAlmacenamientoMb: number | null;
  usuariosActivos: number;
  usuariosInvitados: number;
  almacenamientoBytes: number;
  modulos: Modulo[];
  corte: string;
}

/** Consumo agregado por empresa, sin datos operativos (HU-070). */
@Component({
  selector: 'app-consumo',
  imports: [RouterLink, FechaPipe, Mensajes, Paginador],
  template: `
    <h1 class="titulo">Consumo por empresa</h1>
    <p class="mt-1 text-sm text-slate-600">Las cifras tienen como máximo una hora.</p>
    <app-mensajes [envio]="envio" />

    @if (datos(); as lista) {
      <div class="tarjeta mt-4 overflow-x-auto">
        <table class="tabla">
          <thead>
            <tr>
              <th scope="col">Empresa</th>
              <th scope="col">Plan</th>
              <th scope="col">Usuarios (activos + invitados)</th>
              <th scope="col">Almacenamiento</th>
              <th scope="col">Módulos</th>
              <th scope="col">Corte</th>
            </tr>
          </thead>
          <tbody>
            @for (fila of lista.elementos; track fila.empresaId) {
              <tr>
                <td>
                  <a [routerLink]="['/plataforma/empresas', fila.empresaId]">{{ fila.nombre }}</a>
                  <div class="text-slate-600">{{ fila.estado }}</div>
                </td>
                <td>{{ fila.plan ?? 'Sin plan' }}</td>
                <td>
                  {{ fila.usuariosActivos }} + {{ fila.usuariosInvitados }}
                  @if (fila.maxUsuarios !== null) {
                    de {{ fila.maxUsuarios }}
                  }
                </td>
                <td>{{ espacio(fila) }}</td>
                <td>{{ modulos(fila) }}</td>
                <td>{{ fila.corte | fecha }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-paginador
        [pagina]="lista.pagina"
        [total]="lista.total"
        [tamano]="lista.tamano"
        (cambiar)="ir($event)"
      />
    }
  `,
})
export class Consumo {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly datos = signal<Pagina<ConsumoEmpresa> | null>(null);

  constructor() {
    void this.ir(1);
  }

  protected espacio(fila: ConsumoEmpresa): string {
    const usado = tamanoLegible(fila.almacenamientoBytes);
    return fila.maxAlmacenamientoMb === null
      ? usado
      : `${usado} de ${tamanoLegible(fila.maxAlmacenamientoMb * 1024 * 1024)}`;
  }

  protected modulos(fila: ConsumoEmpresa): string {
    return fila.modulos.map((m) => NOMBRE_MODULO[m]).join(', ');
  }

  protected async ir(pagina: number): Promise<void> {
    await this.envio.ejecutar(async () => {
      this.datos.set(await this.api.get<Pagina<ConsumoEmpresa>>('/plataforma/consumo', { pagina }));
    });
  }
}
