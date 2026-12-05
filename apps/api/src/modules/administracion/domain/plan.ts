/** HU-050 y HU-051: límites de un plan y cercanía del consumo. */

export const MEGABYTE = 1024 * 1024;

/** HU-051 CA2. */
export const UMBRALES = [80, 100] as const;

/** El umbral más alto que el consumo ya alcanzó, o 0. */
export function nivel(consumo: number, maximo: number | null): 0 | 80 | 100 {
  if (maximo === null || maximo <= 0) return 0;
  const porciento = (consumo * 100) / maximo;
  return porciento >= 100 ? 100 : porciento >= 80 ? 80 : 0;
}

/** HU-050 CA4: lo que quedaría por encima de un plan. */
export function excesos(
  consumo: { usuarios: number; bytes: number; modulos: readonly string[] },
  plan: { maxUsuarios: number | null; maxBytes: number | null; modulos: readonly string[] },
): string[] {
  const avisos: string[] = [];
  if (plan.maxUsuarios !== null && consumo.usuarios > plan.maxUsuarios) {
    avisos.push(`Hay ${consumo.usuarios} usuarios y el plan admite ${plan.maxUsuarios}.`);
  }
  if (plan.maxBytes !== null && consumo.bytes > plan.maxBytes) {
    const mb = (bytes: number) => Math.ceil(bytes / MEGABYTE);
    avisos.push(`Se usan ${mb(consumo.bytes)} MB y el plan admite ${mb(plan.maxBytes)} MB.`);
  }
  const fuera = consumo.modulos.filter((m) => !plan.modulos.includes(m));
  if (fuera.length > 0) {
    avisos.push(`Siguen habilitados módulos que el plan no incluye: ${fuera.join(', ')}.`);
  }
  return avisos;
}
