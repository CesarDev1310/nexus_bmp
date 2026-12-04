/** Aviso a los 25 minutos de inactividad: cuando quedan 5 (HU-001 CA10). */
export const UMBRAL_AVISO_SEG = 300;
const CONSULTA_NORMAL_SEG = 30;
const CONSULTA_DURANTE_AVISO_SEG = 10;

export function debeAvisar(restanteSeg: number): boolean {
  return restanteSeg <= UMBRAL_AVISO_SEG;
}

/**
 * Segundos hasta volver a preguntar al servidor, que es quien sabe si hubo actividad en
 * otra pestaña. La consulta es pasiva: no extiende la sesión.
 */
export function proximaConsulta(restanteSeg: number): number {
  if (debeAvisar(restanteSeg)) {
    return Math.max(1, Math.min(CONSULTA_DURANTE_AVISO_SEG, restanteSeg));
  }
  return Math.min(CONSULTA_NORMAL_SEG, restanteSeg - UMBRAL_AVISO_SEG);
}

export function formatoRestante(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
