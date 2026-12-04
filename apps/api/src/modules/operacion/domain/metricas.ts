/** Límites superiores en ms del histograma de latencia. El último tramo es "más de 10 s". */
export const TRAMOS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2000, 3000, 5000, 10000] as const;

export const UMBRAL_ERRORES = 0.02;
export const UMBRAL_P95_MS = 3000;
export const MINUTOS_SOSTENIDOS = 5;

export interface Minuto {
  /** Minutos desde la época. */
  minuto: number;
  total: number;
  errores: number;
  tramos: number[];
}

export function minutoVacio(minuto: number): Minuto {
  return { minuto, total: 0, errores: 0, tramos: new Array<number>(TRAMOS_MS.length + 1).fill(0) };
}

export function anotar(destino: Minuto, duracionMs: number, estado: number): void {
  destino.total += 1;
  if (estado >= 500) destino.errores += 1;
  const tramo = TRAMOS_MS.findIndex((limite) => duracionMs <= limite);
  destino.tramos[tramo === -1 ? TRAMOS_MS.length : tramo] += 1;
}

/** Percentil 95 estimado por exceso: el límite superior del tramo donde cae. */
export function p95(minutos: Minuto[]): number {
  const total = minutos.reduce((suma, m) => suma + m.total, 0);
  if (total === 0) return 0;
  const objetivo = Math.ceil(total * 0.95);
  let acumulado = 0;
  for (let tramo = 0; tramo <= TRAMOS_MS.length; tramo += 1) {
    acumulado += minutos.reduce((suma, m) => suma + m.tramos[tramo], 0);
    if (acumulado >= objetivo) return TRAMOS_MS[tramo] ?? Number.POSITIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
}

export function tasaError(minutos: Minuto[]): number {
  const total = minutos.reduce((suma, m) => suma + m.total, 0);
  return total === 0 ? 0 : minutos.reduce((suma, m) => suma + m.errores, 0) / total;
}

export type TipoAlerta = 'errores_5xx' | 'latencia_p95';

/**
 * Condiciones superadas en cada uno de los últimos 5 minutos completos (HU-075 CA3). Un minuto
 * sin tráfico interrumpe la racha.
 */
export function evaluarAlertas(historial: Minuto[], minutoActual: number): TipoAlerta[] {
  const ventana: Minuto[] = [];
  for (let atras = MINUTOS_SOSTENIDOS; atras >= 1; atras -= 1) {
    const minuto = historial.find((m) => m.minuto === minutoActual - atras);
    if (!minuto || minuto.total === 0) return [];
    ventana.push(minuto);
  }
  const alertas: TipoAlerta[] = [];
  if (ventana.every((m) => tasaError([m]) > UMBRAL_ERRORES)) alertas.push('errores_5xx');
  if (ventana.every((m) => p95([m]) > UMBRAL_P95_MS)) alertas.push('latencia_p95');
  return alertas;
}
