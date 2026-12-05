/** HU-067: solo los campos cambiados, con sus valores anterior y nuevo. */
export interface Cambio {
  campo: string;
  antes: string | null;
  despues: string | null;
}

/** Deja ver que hubo un dato, no cuál: solo los cuatro últimos caracteres (CA2). */
export function enmascarar(valor: string): string {
  return `••••${valor.length > 4 ? valor.slice(-4) : ''}`;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (valor instanceof Date) return valor.toISOString();
  if (Array.isArray(valor)) return valor.length ? valor.map(String).join(', ') : null;
  return typeof valor === 'string' ? valor : JSON.stringify(valor);
}

/**
 * Compara los campos indicados. Los de `reservados` (secretos y datos bancarios) se registran
 * enmascarados: se sabe que cambiaron sin guardar su contenido.
 */
export function diferencias<T>(
  antes: Partial<T>,
  despues: Partial<T>,
  campos: readonly (keyof T & string)[],
  reservados: readonly (keyof T & string)[] = [],
): Cambio[] {
  return campos.flatMap((campo) => {
    const previo = texto(antes[campo]);
    const nuevo = texto(despues[campo]);
    if (previo === nuevo) return [];
    const ver = (valor: string | null) =>
      valor !== null && reservados.includes(campo) ? enmascarar(valor) : valor;
    return { campo, antes: ver(previo), despues: ver(nuevo) };
  });
}
