/** HU-028 y HU-029: cantidades, movimientos y mínimos. */

export const TIPOS_MOVIMIENTO = ['entrada', 'salida', 'transferencia', 'ajuste'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const SENTIDOS = ['aumenta', 'disminuye'] as const;
export type Sentido = (typeof SENTIDOS)[number];

/**
 * Una cantidad no negativa con a lo sumo `decimales` cifras, sin redondear: devuelve null si no
 * lo es. Los ceros finales no cuentan.
 */
export function cantidad(texto: string, decimales: number): string | null {
  const partes = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(texto.trim());
  if (!partes) return null;
  const fraccion = (partes[2] ?? '').replace(/0+$/, '');
  if (fraccion.length > decimales) return null;
  const entero = BigInt(partes[1]).toString();
  return fraccion ? `${entero}.${fraccion}` : entero;
}

export const esCero = (valor: string): boolean => /^0(\.0+)?$/.test(valor);

export const opuesta = (valor: string): string =>
  valor.startsWith('-') ? valor.slice(1) : `-${valor}`;

/** Compara dos cantidades no negativas con hasta 3 decimales. */
export function comparar(a: string, b: string): number {
  const milesimas = (valor: string) => {
    const [entero, fraccion = ''] = valor.split('.');
    return BigInt(entero) * 1000n + BigInt(fraccion.padEnd(3, '0').slice(0, 3));
  };
  const resta = milesimas(a) - milesimas(b);
  return resta === 0n ? 0 : resta > 0n ? 1 : -1;
}

export interface Efecto {
  almacenId: string;
  otroAlmacenId: string | null;
  /** Con signo. */
  cantidad: string;
}

/**
 * Lo que cada movimiento suma o resta, ordenado por almacén para que dos transferencias cruzadas
 * no se bloqueen entre sí.
 */
export function efectos(
  tipo: TipoMovimiento,
  valor: string,
  almacenId: string,
  destinoId: string | null,
  sentido: Sentido | null,
): Efecto[] {
  if (tipo === 'transferencia') {
    const destino = destinoId as string;
    return [
      { almacenId, otroAlmacenId: destino, cantidad: opuesta(valor) },
      { almacenId: destino, otroAlmacenId: almacenId, cantidad: valor },
    ].sort((a, b) => a.almacenId.localeCompare(b.almacenId));
  }
  const resta = tipo === 'salida' || (tipo === 'ajuste' && sentido === 'disminuye');
  return [{ almacenId, otroAlmacenId: null, cantidad: resta ? opuesta(valor) : valor }];
}

/** El tipo del movimiento que corrige a otro. */
export const INVERSO: Record<TipoMovimiento, TipoMovimiento> = {
  entrada: 'salida',
  salida: 'entrada',
  transferencia: 'transferencia',
  ajuste: 'ajuste',
};
