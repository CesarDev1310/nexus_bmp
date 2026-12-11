import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, type Pagina } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { enlaceDe, NOMBRE_FUENTE } from '../../nucleo/ia';
import { Mensajes } from '../../ui/mensajes';
import { Paginador } from '../../ui/paginador';

interface Interaccion {
  id: string;
  usuario: { id: string; nombre?: string };
  fecha: string;
  tipo: 'consulta' | 'resumen';
  consulta: string;
  respuesta: string;
  fuentes: { tipo: string; id: string; titulo: string; enlace: string; citada: boolean }[];
  resultado: 'respondida' | 'sin_informacion' | 'rechazada' | 'error';
  proveedor: string;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

const RESULTADO: Record<Interaccion['resultado'], string> = {
  respondida: 'Respondida',
  sin_informacion: 'Sin información',
  rechazada: 'Rechazada',
  error: 'Con error',
};

/** Quién preguntó qué, con qué fuentes y cuánto consumió (HU-072). Solo para auditoría. */
@Component({
  selector: 'app-registro-ia',
  imports: [FechaPipe, Mensajes, Paginador, RouterLink],
  template: `
    <h1 class="titulo">Consultas al asistente de IA</h1>
    <p class="mt-1 text-sm text-slate-600">
      Se conservan por 5 años. Cada vez que revisa este registro, queda anotado en la auditoría.
      <a routerLink="/auditoria">Volver a la auditoría</a>
    </p>
    <app-mensajes [envio]="envio" />

    @if (lista(); as datos) {
      <p class="mt-3 text-sm text-slate-600" role="status">
        {{ datos.total }} {{ datos.total === 1 ? 'interacción' : 'interacciones' }}
      </p>
      @if (datos.total === 0) {
        <p class="tarjeta mt-2">Todavía nadie consultó al asistente.</p>
      } @else {
        <div class="tarjeta mt-2 overflow-x-auto">
          <table class="tabla">
            <caption class="sr-only">
              Interacciones con el asistente de IA
            </caption>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Persona</th>
                <th scope="col">Consulta</th>
                <th scope="col">Resultado</th>
                <th scope="col">Modelo</th>
                <th scope="col">Consumo</th>
              </tr>
            </thead>
            <tbody>
              @for (fila of datos.elementos; track fila.id) {
                <tr>
                  <td>{{ fila.fecha | fecha }}</td>
                  <td class="break-words">{{ fila.usuario.nombre ?? fila.usuario.id }}</td>
                  <td class="min-w-48 break-words">
                    <details>
                      <summary>
                        {{ fila.tipo === 'resumen' ? 'Resumen: ' : '' }}{{ fila.consulta }}
                      </summary>
                      <p class="mt-2 whitespace-pre-wrap">{{ fila.respuesta }}</p>
                      @if (fila.fuentes.length > 0) {
                        <ul class="mt-2 space-y-1 text-sm">
                          @for (fuente of fila.fuentes; track fuente.id) {
                            <li>
                              {{ fuente.citada ? 'Citada' : 'Enviada como contexto' }} ·
                              {{ nombreFuente(fuente.tipo) }}:
                              <a
                                [routerLink]="destino(fuente.enlace).ruta"
                                [queryParams]="destino(fuente.enlace).params"
                                >{{ fuente.titulo }}</a
                              >
                            </li>
                          }
                        </ul>
                      }
                    </details>
                  </td>
                  <td>{{ resultado(fila.resultado) }}</td>
                  <td class="break-words">{{ fila.modelo }}</td>
                  <td>{{ fila.tokensEntrada }} + {{ fila.tokensSalida }} tokens</td>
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
export class RegistroIA {
  private readonly api = inject(Api);

  protected readonly envio = new Envio();
  protected readonly lista = signal<Pagina<Interaccion> | null>(null);
  protected readonly resultado = (valor: Interaccion['resultado']): string => RESULTADO[valor];
  protected readonly nombreFuente = (tipo: string): string => NOMBRE_FUENTE[tipo] ?? tipo;
  protected readonly destino = enlaceDe;

  constructor() {
    void this.cargar(1);
  }

  protected cargar(pagina: number): Promise<boolean> {
    return this.envio.ejecutar(async () => {
      this.lista.set(await this.api.get<Pagina<Interaccion>>('/ia/interacciones', { pagina }));
    });
  }
}
