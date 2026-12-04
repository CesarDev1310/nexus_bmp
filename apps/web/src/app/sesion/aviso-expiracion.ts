import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SesionService } from './sesion.service';
import { debeAvisar, formatoRestante, proximaConsulta } from './vigencia';

/** Vigila la sesión abierta y avisa antes de que expire (HU-001 CA10). */
@Component({
  selector: 'app-aviso-expiracion',
  template: `
    <dialog
      #dialogo
      role="alertdialog"
      aria-labelledby="aviso-titulo"
      aria-describedby="aviso-texto"
      class="m-auto w-[min(26rem,calc(100%-2rem))] rounded-lg p-6 shadow-xl backdrop:bg-slate-900/60"
      (cancel)="$event.preventDefault()"
    >
      <h2 id="aviso-titulo" class="text-lg font-semibold">Su sesión está por expirar</h2>
      <p id="aviso-texto" class="mt-2">
        @if (porDuracionMaxima()) {
          Alcanzará la duración máxima de 12 horas. Guarde su trabajo y vuelva a ingresar.
        } @else {
          Se cerrará por inactividad.
        }
      </p>
      <p class="mt-2 text-2xl font-semibold tabular-nums">{{ restanteTexto() }}</p>
      <div class="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" class="boton-secundario" (click)="cerrar()">Cerrar sesión</button>
        @if (porDuracionMaxima()) {
          <button type="button" class="boton-primario" (click)="descartar()">Entendido</button>
        } @else {
          <button type="button" class="boton-primario" (click)="continuar()">Continuar</button>
        }
      </div>
      @if (error()) {
        <p role="alert" class="mt-3 text-red-700">{{ error() }}</p>
      }
    </dialog>
  `,
})
export class AvisoExpiracion {
  private readonly servicio = inject(SesionService);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  private readonly restante = signal(0);
  protected readonly restanteTexto = computed(() => formatoRestante(this.restante()));
  protected readonly porDuracionMaxima = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly activa = computed(() => this.servicio.sesion() !== null);
  private consulta?: ReturnType<typeof setTimeout>;
  private segundero?: ReturnType<typeof setInterval>;
  private limite = 0;
  private descartado = false;

  constructor() {
    effect(() => {
      const activa = this.activa();
      untracked(() => (activa ? this.aplicarSesion() : this.detener()));
    });
    inject(DestroyRef).onDestroy(() => this.detener());
  }

  protected async continuar(): Promise<void> {
    this.error.set(null);
    try {
      await this.servicio.continuar();
      this.aplicarSesion();
    } catch {
      this.error.set('No se pudo continuar la sesión. Intente de nuevo.');
      await this.revisar();
    }
  }

  protected async cerrar(): Promise<void> {
    this.error.set(null);
    try {
      await this.servicio.cerrar();
    } catch {
      this.error.set('No se pudo cerrar la sesión. Intente de nuevo.');
    }
  }

  protected descartar(): void {
    this.descartado = true;
    this.dialogo().nativeElement.close();
  }

  /** Toma la vigencia recién informada por el servidor y programa la siguiente consulta. */
  private aplicarSesion(): void {
    const sesion = this.servicio.sesion();
    if (!sesion) return;

    this.limite = Date.now() + sesion.expiraEnSegundos * 1000;
    this.restante.set(sesion.expiraEnSegundos);
    this.porDuracionMaxima.set(sesion.limitadaPorDuracionMaxima);

    const avisar = debeAvisar(sesion.expiraEnSegundos);
    const elemento = this.dialogo().nativeElement;
    if (!avisar) {
      this.descartado = false;
      this.error.set(null);
      if (elemento.open) elemento.close();
    } else if (!elemento.open && !this.descartado) {
      elemento.showModal();
    }

    clearTimeout(this.consulta);
    this.consulta = setTimeout(
      () => void this.revisar(),
      proximaConsulta(sesion.expiraEnSegundos) * 1000,
    );
    clearInterval(this.segundero);
    this.segundero = setInterval(
      () => this.restante.set(Math.max(0, (this.limite - Date.now()) / 1000)),
      1000,
    );
  }

  private async revisar(): Promise<void> {
    clearTimeout(this.consulta);
    try {
      if (await this.servicio.consultar()) this.aplicarSesion();
      else await this.servicio.expirar();
    } catch {
      // Sin conexión o límite de peticiones: se reintenta sin cerrar la sesión.
      this.consulta = setTimeout(() => void this.revisar(), 10_000);
    }
  }

  private detener(): void {
    clearTimeout(this.consulta);
    clearInterval(this.segundero);
    this.descartado = false;
    this.error.set(null);
    const elemento = this.dialogo().nativeElement;
    if (elemento.open) elemento.close();
  }
}
