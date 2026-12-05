/** Jerarquías de áreas y cargos (HU-012 CA1 y CA3). */

export const MAXIMO_NIVELES = 6;

export interface Nodo {
  id: string;
  padreId: string | null;
}

/** Nivel del nodo, empezando en 1 para las raíces. */
export function nivel(nodos: Nodo[], id: string | null): number {
  const padres = new Map(nodos.map((n) => [n.id, n.padreId]));
  let actual = id;
  let niveles = 0;
  // El límite evita un bucle si los datos ya tuvieran un ciclo.
  while (actual && niveles <= nodos.length) {
    niveles += 1;
    actual = padres.get(actual) ?? null;
  }
  return niveles;
}

/** El nodo y todo lo que cuelga de él. */
export function subarbol(nodos: Nodo[], id: string): Set<string> {
  const ids = new Set([id]);
  let creciendo = true;
  while (creciendo) {
    creciendo = false;
    for (const n of nodos) {
      if (n.padreId && ids.has(n.padreId) && !ids.has(n.id)) {
        ids.add(n.id);
        creciendo = true;
      }
    }
  }
  return ids;
}

/** Colgar `id` de `padreId` cerraría un ciclo. */
export function creaCiclo(nodos: Nodo[], id: string, padreId: string | null): boolean {
  return padreId !== null && subarbol(nodos, id).has(padreId);
}

/** Niveles que ocupa el nodo junto con sus descendientes. */
export function altura(nodos: Nodo[], id: string): number {
  const base = nivel(nodos, id);
  return Math.max(...[...subarbol(nodos, id)].map((hijo) => nivel(nodos, hijo) - base + 1));
}
