import { Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../nucleo/api';
import { Envio } from '../../nucleo/envio';
import { FechaPipe } from '../../nucleo/formato';
import { Campo } from '../../ui/campo';
import { ConfirmacionService } from '../../ui/confirmacion';
import { Mensajes } from '../../ui/mensajes';

interface Paquete {
  id: string;
  estado: string;
  correo: string;
  telefono: string;
  solicitudRecibidaEn: string;
  llamadaConfirmadaEn: string;
  verificadoPor: string;
  expiraEn: string | null;
}

const VACIO = { correoRemitente: '', solicitudRecibidaEn: '', llamadaConfirmadaEn: '' };

/** Entrega de los datos de la empresa a su contacto (HU-080). */
@Component({
  selector: 'app-paquetes',
  imports: [FormsModule, Campo, Mensajes, FechaPipe],
  host: { class: 'block' },
  template: `
    <h2 id="t-paquetes" class="text-lg font-semibold">Entrega de datos</h2>
    <p class="mt-1 text-sm text-slate-600">
      El contacto de la empresa recibe un enlace que vence en 72 horas y la clave por mensaje de
      texto. Desde la plataforma no se puede abrir ni descargar el paquete.
    </p>
    <app-mensajes [envio]="envio" />

    <form class="mt-3 grid gap-3 sm:grid-cols-3" (ngSubmit)="pedir()" novalidate>
      <app-campo
        etiqueta="Correo que envió la solicitud"
        [obligatorio]="true"
        [error]="envio.errorDe('correoRemitente')"
      >
        <input
          class="campo"
          type="email"
          name="correoRemitente"
          maxlength="254"
          [(ngModel)]="pedido.correoRemitente"
        />
      </app-campo>
      <app-campo
        etiqueta="Solicitud recibida"
        [obligatorio]="true"
        [error]="envio.errorDe('solicitudRecibidaEn')"
      >
        <input
          class="campo"
          type="datetime-local"
          name="recibida"
          [(ngModel)]="pedido.solicitudRecibidaEn"
        />
      </app-campo>
      <app-campo
        etiqueta="Llamada de confirmación"
        [obligatorio]="true"
        [error]="envio.errorDe('llamadaConfirmadaEn')"
      >
        <input
          class="campo"
          type="datetime-local"
          name="llamada"
          [(ngModel)]="pedido.llamadaConfirmadaEn"
        />
      </app-campo>
      <div class="flex flex-wrap gap-2 sm:col-span-3">
        <button type="submit" class="boton-primario" [disabled]="envio.ocupado()">
          Generar paquete
        </button>
        <button type="button" class="boton-secundario" (click)="actualizar()">
          Actualizar estado
        </button>
      </div>
    </form>

    <ul class="mt-3 divide-y divide-slate-200">
      @for (item of paquetes(); track item.id) {
        <li class="py-2 break-words">
          <p>
            <strong>{{ item.estado }}</strong> · {{ item.correo }} · {{ item.telefono }}
            @if (item.expiraEn) {
              · Vence {{ item.expiraEn | fecha }}
            }
          </p>
          <p class="text-sm text-slate-700">
            Solicitado {{ item.solicitudRecibidaEn | fecha }}; confirmado por llamada
            {{ item.llamadaConfirmadaEn | fecha }} por {{ item.verificadoPor }}.
          </p>
        </li>
      }
    </ul>
  `,
})
export class Paquetes implements OnInit {
  private readonly api = inject(Api);
  private readonly confirmacion = inject(ConfirmacionService);
  readonly empresaId = input.required<string>();

  protected readonly envio = new Envio();
  protected readonly paquetes = signal<Paquete[]>([]);
  protected pedido = { ...VACIO };

  ngOnInit(): void {
    void this.actualizar();
  }

  private ruta(): string {
    return `/plataforma/empresas/${this.empresaId()}/paquetes`;
  }

  protected async actualizar(): Promise<void> {
    await this.envio.ejecutar(() => this.cargar());
  }

  private async cargar(): Promise<void> {
    this.paquetes.set(await this.api.get<Paquete[]>(this.ruta()));
  }

  protected async pedir(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Generar el paquete de datos',
      texto: 'Confirme que llamó al teléfono registrado y que la empresa reconoció su solicitud.',
      accion: 'Generar',
    });
    if (!confirmado) return;
    // Los campos de fecha y hora son locales; el servidor recibe el instante.
    const instante = (valor: string) => (valor ? new Date(valor).toISOString() : '');
    await this.envio.ejecutar(async () => {
      await this.api.post(this.ruta(), {
        correoRemitente: this.pedido.correoRemitente.trim(),
        solicitudRecibidaEn: instante(this.pedido.solicitudRecibidaEn),
        llamadaConfirmadaEn: instante(this.pedido.llamadaConfirmadaEn),
      });
      this.pedido = { ...VACIO };
      await this.cargar();
    }, 'Paquete pedido. Se enviará al contacto cuando esté listo.');
  }
}
