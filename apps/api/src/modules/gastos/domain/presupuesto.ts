/** HU-033: cuánto de un presupuesto se ha ejecutado y qué umbrales cruzó. */
import { centimos, deCentimos } from '../../../shared/dinero';

export const ESTADOS_PRESUPUESTO = ['Borrador', 'Aprobado', 'Reemplazado'] as const;
export type EstadoPresupuesto = (typeof ESTADOS_PRESUPUESTO)[number];

export const UMBRALES_POR_DEFECTO: readonly number[] = [80, 100];

/** Un año (`2026`) o un mes (`2026-12`). */
export const PERIODO = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

/** Los periodos a los que pertenece un día `AAAA-MM-DD`: su año y su mes. */
export const periodosDe = (fecha: string): string[] => [fecha.slice(0, 4), fecha.slice(0, 7)];

export interface Ejecucion {
  ejecutado: string;
  saldo: string;
  /** Lo ejecutado sobre lo presupuestado, con un decimal; null si el presupuesto es 0. */
  porcentaje: string | null;
  sobregiro: boolean;
}

/** CA2: un presupuesto 0 no divide por cero. */
export function ejecucion(monto: string, ejecutado: string): Ejecucion {
  const total = centimos(monto);
  const usado = centimos(ejecutado);
  const saldo = total - usado;
  let porcentaje: string | null = null;
  if (total > 0n) {
    const decimas = (usado * 1000n + total / 2n) / total;
    porcentaje = `${decimas / 10n}.${decimas % 10n}`;
  }
  return {
    ejecutado: deCentimos(usado),
    saldo: saldo < 0n ? `-${deCentimos(-saldo)}` : deCentimos(saldo),
    porcentaje,
    sobregiro: saldo < 0n,
  };
}

/** CA3: los umbrales que lo ejecutado alcanza. Sobre un presupuesto 0, cualquier gasto los cruza. */
export function cruzados(monto: string, ejecutado: string, umbrales: readonly number[]): number[] {
  const total = centimos(monto);
  const usado = centimos(ejecutado);
  if (usado === 0n) return [];
  return umbrales.filter((u) => usado * 100n >= total * BigInt(u)).sort((a, b) => a - b);
}
