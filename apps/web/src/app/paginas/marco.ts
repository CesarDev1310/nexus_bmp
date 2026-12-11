import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AccesoService } from '../nucleo/acceso.service';
import { Envio } from '../nucleo/envio';
import { NotificacionesService, SONDEO_MS, topeVisual } from '../nucleo/notificaciones.service';
import { SesionService } from '../sesion/sesion.service';
import { Icono } from '../ui/icono';
import { Mensajes } from '../ui/mensajes';

interface Enlace {
  ruta: string;
  texto: string;
  icono: string;
}

interface Grupo {
  titulo: string;
  enlaces: Enlace[];
}

/** Barra lateral, cabecera y menú según módulos y permisos (HU-002). */
@Component({
  selector: 'app-marco',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Mensajes, Icono],
  host: { '(document:keydown.escape)': 'abierto.set(false)' },
  template: `
    @if (sesion.sesion(); as actual) {
      <a
        href="#contenido"
        class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:p-3 focus:shadow-elevada"
        (click)="$event.preventDefault(); contenido.focus()"
      >
        Saltar al contenido
      </a>

      <div class="min-h-screen lg:flex">
        @if (abierto()) {
          <div
            class="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
            aria-hidden="true"
            (click)="abierto.set(false)"
          ></div>
        }

        <aside [class]="claseLateral()">
          <div class="flex items-center justify-between gap-3 px-5 pt-5 pb-4">
            <a routerLink="/" class="flex min-w-0 items-center gap-3 rounded-md">
              <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" class="shrink-0">
                <rect width="36" height="36" rx="9" fill="#3a6dad" />
                <path
                  d="M10 26V10l16 16V10"
                  fill="none"
                  stroke="#fff"
                  stroke-width="3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span class="min-w-0">
                <span class="block text-lg leading-tight font-semibold tracking-wide text-white"
                  >NEXUS</span
                >
                <span class="block text-[11px] tracking-wider text-blue-300 uppercase">
                  Business Management
                </span>
              </span>
            </a>
            <button
              type="button"
              class="rounded-md p-2 text-blue-200 hover:bg-white/10 lg:hidden"
              (click)="abierto.set(false)"
            >
              <app-icono nombre="cerrar" />
              <span class="sr-only">Cerrar panel</span>
            </button>
          </div>

          <nav
            id="menu"
            aria-label="Principal"
            class="flex-1 overflow-y-auto px-3 pb-4 [scrollbar-color:#28559a_transparent] [scrollbar-width:thin]"
          >
            @for (grupo of grupos(); track grupo.titulo) {
              <section class="mt-4 first:mt-0">
                <p
                  class="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-blue-300 uppercase"
                  aria-hidden="true"
                >
                  {{ grupo.titulo }}
                </p>
                <ul class="space-y-0.5" [attr.aria-label]="grupo.titulo">
                  @for (enlace of grupo.enlaces; track enlace.ruta) {
                    <li>
                      <a
                        [routerLink]="enlace.ruta"
                        routerLinkActive="!bg-white/12 !text-white font-semibold shadow-[inset_3px_0_0_#7ea6dc]"
                        [routerLinkActiveOptions]="{ exact: enlace.ruta === '/' }"
                        ariaCurrentWhenActive="page"
                        class="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-blue-100 transition-colors hover:bg-white/8 hover:text-white"
                      >
                        <app-icono [nombre]="enlace.icono" [tamano]="19" />
                        <span class="min-w-0 break-words">{{ enlace.texto }}</span>
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }
          </nav>

          <div class="border-t border-white/10 p-3">
            <div class="flex items-center gap-3 px-2 py-2">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-full bg-blue-600 text-sm font-semibold text-white"
                aria-hidden="true"
              >
                {{ iniciales() }}
              </span>
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-white">{{ nombre() }}</span>
                <span class="block truncate text-xs text-blue-300">{{
                  actual.usuario.correo
                }}</span>
              </span>
            </div>
            <button
              type="button"
              class="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-sm text-blue-100 transition-colors hover:bg-white/8 hover:text-white"
              (click)="cerrar()"
            >
              <app-icono nombre="salir" [tamano]="19" />
              Cerrar sesión
            </button>
          </div>
        </aside>

        <div class="flex min-w-0 flex-1 flex-col">
          <header
            class="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6"
          >
            <div class="flex min-w-0 items-center gap-3">
              <button
                type="button"
                class="boton-secundario !px-2.5 lg:hidden"
                aria-controls="menu"
                [attr.aria-expanded]="abierto()"
                (click)="abierto.set(!abierto())"
              >
                <app-icono nombre="menu" />
                <span class="sr-only">Menú</span>
              </button>
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-slate-900">
                  {{ actual.empresa?.nombreComercial ?? 'Plataforma NEXUS' }}
                </p>
                <p class="truncate text-xs text-slate-600">
                  {{
                    actual.esPlataforma ? 'Administración de la plataforma' : 'Espacio de trabajo'
                  }}
                </p>
              </div>
            </div>
            @if (!actual.esPlataforma) {
              <a routerLink="/notificaciones" class="boton-secundario relative gap-2">
                <app-icono nombre="campana" />
                <span class="max-sm:sr-only">Notificaciones</span>
                @if (noLeidas() > 0) {
                  <span
                    class="rounded-full bg-red-700 px-2 text-xs leading-5 font-semibold text-white"
                  >
                    {{ tope(noLeidas()) }}
                  </span>
                  <span class="sr-only">sin leer</span>
                } @else {
                  <span class="sr-only">, ninguna sin leer</span>
                }
              </a>
            }
          </header>

          <main
            #contenido
            id="contenido"
            tabindex="-1"
            class="mx-auto w-full max-w-7xl flex-1 p-4 outline-none sm:p-6 lg:p-8"
          >
            <app-mensajes [envio]="envio" />
            <router-outlet />
          </main>
        </div>
      </div>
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

  /** Fija en pantallas anchas; cajón sobre el contenido en las angostas. */
  protected readonly claseLateral = computed(
    () =>
      'fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col bg-blue-950 text-blue-100 shadow-elevada transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-64 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:shadow-none ' +
      (this.abierto() ? 'translate-x-0' : 'max-lg:invisible max-lg:-translate-x-full'),
  );

  protected readonly nombre = computed(() => {
    const u = this.sesion.sesion()?.usuario;
    return u ? `${u.nombres} ${u.apellidos}`.trim() : '';
  });

  protected readonly iniciales = computed(() => {
    const u = this.sesion.sesion()?.usuario;
    return u ? `${u.nombres[0] ?? ''}${u.apellidos[0] ?? ''}`.toUpperCase() : '';
  });

  protected readonly grupos = computed<Grupo[]>(() => {
    const actual = this.sesion.sesion();
    const a = this.acceso;
    const enlace = (ruta: string, texto: string, icono: string): Enlace => ({ ruta, texto, icono });
    const grupo = (titulo: string, lista: (Enlace | false)[]): Grupo => ({
      titulo,
      enlaces: lista.filter((e): e is Enlace => !!e),
    });
    const cuenta = grupo('Cuenta', [enlace('/cuenta', 'Mi cuenta', 'cuenta')]);

    if (actual?.esPlataforma) {
      return [
        grupo('Plataforma', [
          enlace('/plataforma/empresas', 'Empresas', 'empresas'),
          enlace('/plataforma/planes', 'Planes', 'planes'),
          enlace('/plataforma/consumo', 'Consumo', 'consumo'),
          enlace('/plataforma/avisos', 'Avisos', 'avisos'),
          enlace('/plataforma/retencion', 'Retención', 'retencion'),
          enlace('/plataforma/superadministradores', 'Superadministradores', 'superadmin'),
        ]),
        cuenta,
      ];
    }
    const puedeReportar = a.puede('reportes');
    return [
      grupo('General', [
        enlace('/', 'Inicio', 'inicio'),
        enlace('/asistente', 'Asistente', 'asistente'),
      ]),
      grupo('Solicitudes', [
        a.tiene('solicitudes') && enlace('/solicitudes', 'Solicitudes', 'solicitudes'),
        a.puede('solicitudes', 'crear') && enlace('/solicitudes/nueva', 'Nueva solicitud', 'nueva'),
      ]),
      grupo('Compras', [
        a.puede('compras') && enlace('/ordenes-compra', 'Órdenes de compra', 'compras'),
        a.puede('compras') &&
          enlace('/ordenes-compra/cotizaciones', 'Cotizaciones', 'cotizaciones'),
        a.puede('compras') && enlace('/proveedores', 'Proveedores', 'proveedores'),
      ]),
      grupo('Finanzas', [
        a.puede('gastos') && enlace('/gastos', 'Gastos', 'gastos'),
        a.vePresupuestos() && enlace('/presupuestos', 'Presupuestos', 'presupuestos'),
      ]),
      grupo('Inventario', [
        a.puede('inventario') && enlace('/inventario', 'Inventario', 'inventario'),
        a.puede('inventario') && enlace('/activos', 'Activos', 'activos'),
      ]),
      grupo('Trabajo', [
        a.puede('tareas') && enlace('/tareas', 'Tareas', 'tareas'),
        a.puede('documentos') && enlace('/documentos', 'Documentos', 'documentos'),
      ]),
      grupo('Análisis', [
        a.tiene('solicitudes') &&
          puedeReportar &&
          enlace('/indicadores', 'Indicadores', 'indicadores'),
        puedeReportar &&
          (a.puede('gastos') || a.puede('compras')) &&
          enlace('/reportes/gastos-y-compras', 'Gastos y compras', 'gastos'),
        puedeReportar && enlace('/reportes/tendencias', 'Tendencias', 'tendencias'),
        puedeReportar && enlace('/reportes/anomalias', 'Anomalías', 'anomalias'),
        a.puede('compras') && enlace('/reportes/compras', 'Reporte de compras', 'compras'),
        a.puede('inventario') &&
          enlace('/reportes/inventario', 'Reporte de inventario', 'inventario'),
      ]),
      grupo('Administración', [
        a.puede('auditoria') && enlace('/auditoria', 'Auditoría', 'auditoria'),
        a.puede('configuracion') && enlace('/configuracion', 'Configuración', 'configuracion'),
      ]),
      cuenta,
    ].filter((g) => g.enlaces.length > 0);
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
