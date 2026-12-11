import { Component, input } from '@angular/core';

/** Pantallas previas a la sesión: panel de marca en escritorio y columna única en móvil. */
@Component({
  selector: 'app-marco-publico',
  template: `
    <div class="min-h-screen lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside
        class="relative hidden flex-col justify-between overflow-hidden bg-blue-950 p-12 text-blue-100 lg:flex xl:p-16"
        aria-hidden="true"
      >
        <div
          class="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-blue-700/30 blur-3xl"
        ></div>
        <div
          class="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-blue-500/20 blur-3xl"
        ></div>

        <div class="relative flex items-center gap-3">
          <svg width="40" height="40" viewBox="0 0 36 36">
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
          <span class="text-xl font-semibold tracking-wide text-white">NEXUS</span>
        </div>

        <div class="relative max-w-md">
          <p class="text-3xl leading-snug font-semibold text-white xl:text-4xl">
            Gestión empresarial clara, ordenada y trazable.
          </p>
          <ul class="mt-8 space-y-4 text-[15px]">
            @for (punto of puntos; track punto) {
              <li class="flex items-start gap-3">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#7ea6dc"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="mt-0.5 shrink-0"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="m8.5 12.2 2.5 2.5 4.5-5" />
                </svg>
                <span>{{ punto }}</span>
              </li>
            }
          </ul>
        </div>

        <p class="relative text-xs text-blue-300">NEXUS Business Management Platform</p>
      </aside>

      <main class="flex min-h-screen flex-col justify-center bg-white px-6 py-10 sm:px-12">
        <div class="mx-auto w-full max-w-sm">
          <div class="mb-8 flex items-center gap-3 lg:hidden">
            <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
              <rect width="36" height="36" rx="9" fill="#1d4580" />
              <path
                d="M10 26V10l16 16V10"
                fill="none"
                stroke="#fff"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span class="text-lg font-semibold tracking-wide text-blue-950">NEXUS</span>
          </div>
          <h1 class="titulo">{{ titulo() }}</h1>
          <ng-content />
        </div>
      </main>
    </div>
  `,
})
export class MarcoPublico {
  readonly titulo = input.required<string>();

  protected readonly puntos = [
    'Solicitudes y aprobaciones con historial completo.',
    'Compras, gastos e inventario en un solo lugar.',
    'Cada empresa ve únicamente sus propios datos.',
    'Asistente de IA que respeta los permisos de cada persona.',
  ];
}
