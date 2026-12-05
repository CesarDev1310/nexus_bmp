/** Un envío y hasta 3 reintentos con espera creciente (HU-079 CA2). */
export const ESPERAS_REINTENTO_SEG = [60, 300, 1800] as const;

/** Segundos hasta el próximo intento, o null si el fallo es definitivo. */
export function esperaTras(intentosHechos: number): number | null {
  return ESPERAS_REINTENTO_SEG[intentosHechos - 1] ?? null;
}
