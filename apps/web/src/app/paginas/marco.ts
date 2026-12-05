import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AccesoService } from '../nucleo/acceso.service';
import { Envio } from '../nucleo/envio';
import { NotificacionesService, SONDEO_MS, topeVisual } from '../nucleo/notificaciones.service';
import { SesionService } from '../sesion/sesion.service';
import { Mensajes } from '../ui/mensajes';

interface Enlace {
  ruta: string;
  texto: string;
}

/** Cabecera y menú según módulos y permisos (HU-002). */
@Component({
  selector: 'app-marco',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Mensajes],
  template: `
    @if (sesion.sesion(); as actual) {
      <a
        href="#contenido"
        class="sr-only focus:not-sr-only focus:block focus:bg-white focus:p-3"
        (click)="$event.preventDefault(); contenido.focus()"
      >
        Saltar al contenido
      </a>
      <header class="border-b border-slate-300 bg-white">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-3">
          <div class="min-w-0">
            <a routerLink="/" class="font-semibold">NEXUS</a>
            <p class="text-sm break-words text-slate-600">
              {{ actual.empresa?.nombreComercial ?? 'Plataforma' }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            @if (!actual.esPlataforma) {
              <a routerLink="/notificaciones" class="boton-secundario gap-2">
                Notificaciones
                @if (noLeidas() > 0) {
                  <span class="rounded-full bg-red-700 px-2 text-sm text-white">
                    {{ tope(noLeidas()) }}
                  </span>
                  <span class="sr-only">sin leer</span>
                } @else {
                  <span class="sr-only">, ninguna sin leer</span>
                }
              </a>
            }
            <button
              type="button"
              class="boton-secundario md:hidden"
              aria-controls="menu"
              [attr.aria-expanded]="abierto()"
              (click)="abierto.set(!abierto())"
            >
              Menú
            </button>
          </div>
        </div>
        <nav
          id="menu"
          aria-label="Principal"
          class="mx-auto max-w-6xl px-3 pb-3 md:block"
          [class.hidden]="!abierto()"
        >
          <ul class="flex flex-col gap-1 md:flex-row md:flex-wrap">
            @for (enlace of enlaces(); track enlace.ruta) {
              <li>
                <a
                  [routerLink]="enlace.ruta"
                  routerLinkActive="bg-blue-100 font-semibold"
                  [routerLinkActiveOptions]="{ exact: enlace.ruta === '/' }"
                  ariaCurrentWhenActive="page"
                  class="flex min-h-11 items-center rounded-md px-3 hover:bg-slate-100"
                >
                  {{ enlace.texto }}
                </a>
              </li>
            }
            <li>
              <button
                type="button"
                class="flex min-h-11 w-full cursor-pointer items-center rounded-md px-3 hover:bg-slate-100"
                (click)="cerrar()"
              >
                Cerrar sesión
              </button>
            </li>
          </ul>
        </nav>
      </header>
      <main #contenido id="contenido" tabindex="-1" class="mx-auto max-w-6xl p-4">
        <app-mensajes [envio]="envio" />
        <router-outlet />
      </main>
    }
  `,
})
export class Marco {
  protected readonly sesion = inject(SesionService);
  private readonly acceso = inject(AccesoService);
  private readonly avisos = inject(NotificacionesService);

  protected readonly envio = new Envio();
  protected readonly abierto = signal(false);
  protected readonly noLeidas = this.avisos.noLeidas;
  protected readonly tope = topeVisual;

  protected readonly enlaces = computed<Enlace[]>(() => {
    const actual = this.sesion.sesion();
    const lista: (Enlace | false)[] = actual?.esPlataforma
      ? [
          { ruta: '/plataforma/empresas', texto: 'Empresas' },
          { ruta: '/plataforma/planes', texto: 'Planes' },
          { ruta: '/plataforma/consumo', texto: 'Consumo' },
          { ruta: '/plataforma/avisos', texto: 'Avisos' },
          { ruta: '/plataforma/retencion', texto: 'Retención' },
          { ruta: '/plataforma/superadministradores', texto: 'Superadministradores' },
        ]
      : [
          { ruta: '/', texto: 'Inicio' },
          this.acceso.tiene('solicitudes') && { ruta: '/solicitudes', texto: 'Solicitudes' },
          this.acceso.puede('solicitudes', 'crear') && {
            ruta: '/solicitudes/nueva',
            texto: 'Nueva solicitud',
          },
          this.acceso.puede('compras') && { ruta: '/ordenes-compra', texto: 'Órdenes de compra' },
          this.acceso.puede('compras') && {
            ruta: '/ordenes-compra/cotizaciones',
            texto: 'Cotizaciones',
          },
          this.acceso.puede('compras') && { ruta: '/proveedores', texto: 'Proveedores' },
          this.acceso.puede('compras') && {
            ruta: '/reportes/compras',
            texto: 'Reporte de compras',
          },
          this.acceso.puede('inventario') && { ruta: '/inventario', texto: 'Inventario' },
          this.acceso.puede('inventario') && { ruta: '/activos', texto: 'Activos' },
          this.acceso.puede('inventario') && {
            ruta: '/reportes/inventario',
            texto: 'Reporte de inventario',
          },
          this.acceso.puede('gastos') && { ruta: '/gastos', texto: 'Gastos' },
          this.acceso.vePresupuestos() && { ruta: '/presupuestos', texto: 'Presupuestos' },
          this.acceso.puede('tareas') && { ruta: '/tareas', texto: 'Tareas' },
          this.acceso.puede('documentos') && { ruta: '/documentos', texto: 'Documentos' },
          this.acceso.tiene('solicitudes') &&
            this.acceso.puede('reportes') && { ruta: '/indicadores', texto: 'Indicadores' },
          this.acceso.puede('reportes') &&
            (this.acceso.puede('gastos') || this.acceso.puede('compras')) && {
              ruta: '/reportes/gastos-y-compras',
              texto: 'Gastos y compras',
            },
          this.acceso.puede('reportes') && { ruta: '/reportes/tendencias', texto: 'Tendencias' },
          this.acceso.puede('auditoria') && { ruta: '/auditoria', texto: 'Auditoría' },
          this.acceso.puede('configuracion') && { ruta: '/configuracion', texto: 'Configuración' },
        ];
    return [...lista.filter((e): e is Enlace => !!e), { ruta: '/cuenta', texto: 'Mi cuenta' }];
  });

  constructor() {
    const router = inject(Router);
    // Las pantallas sin guarda de empresa, como Mi cuenta, también arman el menú completo.
    this.acceso.cargar().catch(() => undefined);
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.abierto.set(false);
        this.sondear();
      });
    this.sondear();
    const intervalo = setInterval(() => this.sondear(), SONDEO_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));
  }

  private sondear(): void {
    const actual = this.sesion.sesion();
    if (actual && !actual.esPlataforma) void this.avisos.refrescar();
  }

  protected async cerrar(): Promise<void> {
    await this.envio.ejecutar(() => this.sesion.cerrar());
  }
}
