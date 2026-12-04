// Retención de 30 días (HU-074 CA2).
export const RETENCION_DIAS = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

export function marca(fecha) {
  return fecha
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export function fechaDe(nombre) {
  const partes = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(nombre);
  if (!partes) return null;
  const [, a, m, d, h, min, s] = partes;
  return new Date(`${a}-${m}-${d}T${h}:${min}:${s}Z`);
}

/**
 * Nombres que superan la retención. Con `conservarUltimo` nunca se borra la copia más
 * reciente, aunque sea vieja: sin ella no habría desde dónde restaurar.
 */
export function vencidos(nombres, ahora, { conservarUltimo = false } = {}) {
  const fechados = nombres.filter((n) => fechaDe(n)).sort();
  const ultimo = conservarUltimo ? fechados.at(-1) : null;
  return fechados.filter(
    (n) => n !== ultimo && ahora.getTime() - fechaDe(n).getTime() > RETENCION_DIAS * DIA_MS,
  );
}
