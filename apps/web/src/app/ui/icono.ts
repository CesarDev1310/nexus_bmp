import { Component, computed, input } from '@angular/core';

/** Trazos de cada ícono en una cuadrícula de 24 × 24. Línea de 1.75 px, sin relleno. */
const TRAZOS: Record<string, string[]> = {
  inicio: ['M3 11.5 12 4l9 7.5', 'M5.5 10v10h13V10', 'M10 20v-5.5h4V20'],
  solicitudes: ['M7 3.5h7.5L19 8v12.5H7z', 'M14.5 3.5V8H19', 'M10 12.5h6M10 16h6'],
  nueva: ['M12 5v14M5 12h14'],
  compras: ['M3 4.5h2.2l2.2 10.3h9.6l1.9-7.3H6.2', 'M9.5 19.5h.01M16.5 19.5h.01'],
  cotizaciones: ['M5 4h11l3 3v13H5z', 'M8.5 11h7M8.5 14.5h7M8.5 8h3'],
  proveedores: ['M3.5 20.5v-12l8.5-4.5 8.5 4.5v12', 'M3.5 20.5h17', 'M9 20.5v-6h6v6'],
  inventario: ['M4 7.5 12 3.5l8 4v9l-8 4-8-4z', 'M4 7.5l8 4 8-4M12 11.5v9'],
  activos: ['M4 6h16v10H4z', 'M2.5 19.5h19', 'M9 16v3.5M15 16v3.5'],
  gastos: [
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
    'M12 7v10M14.8 9.3c-.4-.8-1.4-1.3-2.8-1.3-1.7 0-2.8.8-2.8 2 0 3 5.6 1.2 5.6 4.2 0 1.2-1.1 2-2.8 2-1.4 0-2.5-.6-2.9-1.5',
  ],
  presupuestos: ['M4 20V10M10 20V4M16 20v-7M22 20H2.5'],
  tareas: ['M4.5 4.5h15v15h-15z', 'M8.5 12.2l2.5 2.6 4.5-5.3'],
  documentos: ['M3.5 6.5h6l2 2.2h9v10.8h-17z'],
  indicadores: ['M4 19.5 9.5 13l3.5 3.5L20 8', 'M15 8h5v5'],
  tendencias: ['M3.5 17 9 11.5l3.5 3L20.5 6'],
  anomalias: ['M12 4 21.5 20h-19z', 'M12 10v4.5M12 17.2v.01'],
  asistente: [
    'M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z',
    'M19 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  ],
  auditoria: ['M12 3 20 6v6c0 4.7-3.3 7.8-8 9-4.7-1.2-8-4.3-8-9V6z', 'M8.8 12l2.2 2.2 4.2-4.4'],
  configuracion: [
    'M4 7h9M17 7h3M4 17h3M11 17h9',
    'M13 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  ],
  cuenta: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20.5c0-3.9 3.4-6 7.5-6s7.5 2.1 7.5 6'],
  empresas: [
    'M4.5 20.5v-15l8-2v17',
    'M12.5 9.5h7v11',
    'M8 8.5h1.5M8 12h1.5M8 15.5h1.5M15.5 13.5H17M15.5 17H17',
  ],
  planes: ['M3.5 6.5h17v11h-17z', 'M3.5 10.5h17M7 15h3'],
  consumo: ['M12 4a8 8 0 1 0 8 8', 'M12 4v8h8'],
  avisos: ['M5 16V11a7 7 0 0 1 14 0v5l1.5 2h-17z', 'M10 20.5a2 2 0 0 0 4 0'],
  retencion: ['M12 4a8 8 0 1 0 8 8', 'M12 7.5V12l3 2'],
  superadmin: ['M12 3 20 6v6c0 4.7-3.3 7.8-8 9-4.7-1.2-8-4.3-8-9V6z', 'M12 8.5v4M12 15.2v.01'],
  campana: ['M5 16V11a7 7 0 0 1 14 0v5l1.5 2h-17z', 'M10 20.5a2 2 0 0 0 4 0'],
  menu: ['M4 6.5h16M4 12h16M4 17.5h16'],
  cerrar: ['M6 6l12 12M18 6 6 18'],
  salir: ['M10 4.5H5v15h5', 'M14.5 8l4 4-4 4M18 12H9.5'],
  derecha: ['M9 5l7 7-7 7'],
};

/** Ícono decorativo: el texto que lo acompaña es el que se anuncia. */
@Component({
  selector: 'app-icono',
  template: `
    <svg
      class="shrink-0"
      [attr.width]="tamano()"
      [attr.height]="tamano()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      @for (d of trazos(); track $index) {
        <path [attr.d]="d" />
      }
    </svg>
  `,
  host: { class: 'inline-flex' },
})
export class Icono {
  readonly nombre = input.required<string>();
  readonly tamano = input(20);
  protected readonly trazos = computed(() => TRAZOS[this.nombre()] ?? TRAZOS['inicio']);
}
