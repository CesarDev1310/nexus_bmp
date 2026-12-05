/** D-15: importes como texto decimal exacto, redondeando mitad hacia arriba. */

/** Redondea alejándose de cero. Devuelve null si el texto no es un número decimal. */
export function decimal(valor: unknown, cifras: number): string | null {
  const texto = typeof valor === 'number' ? String(valor) : valor;
  if (typeof texto !== 'string') return null;
  const partes = /^(-?)(\d{1,12})(?:\.(\d{1,12}))?$/.exec(texto.trim());
  if (!partes) return null;
  const [, signo, entero, fraccion = ''] = partes;
  const rellena = fraccion.padEnd(cifras + 1, '0');
  let unidades = BigInt(entero + rellena.slice(0, cifras));
  if (rellena[cifras] >= '5') unidades += 1n;
  const digitos = unidades.toString().padStart(cifras + 1, '0');
  const resultado = `${digitos.slice(0, -cifras)}.${digitos.slice(-cifras)}`;
  return signo && unidades !== 0n ? `-${resultado}` : resultado;
}

/** Un importe no negativo, con hasta 2 decimales, en céntimos. */
export function centimos(importe: string): bigint {
  const [entero, decimales = ''] = importe.split('.');
  return BigInt(entero) * 100n + BigInt(decimales.padEnd(2, '0').slice(0, 2));
}

export function deCentimos(valor: bigint): string {
  const digitos = valor.toString().padStart(3, '0');
  return `${digitos.slice(0, -2)}.${digitos.slice(-2)}`;
}

/** División con redondeo mitad hacia arriba de dos enteros no negativos. */
const dividir = (valor: bigint, entre: bigint): bigint => (valor + entre / 2n) / entre;

/** Subtotal más impuesto, redondeando cada paso. */
export function totalDeLinea(cantidad: string, precio: string, tasa: string): string {
  const subtotal = dividir(centimos(cantidad) * centimos(precio), 100n);
  const impuesto = dividir(subtotal * centimos(tasa), 10_000n);
  return deCentimos(subtotal + impuesto);
}

export const sumar = (montos: string[]): string =>
  deCentimos(montos.reduce((suma, monto) => suma + centimos(monto), 0n));

/** HU-060 CA4: a la moneda base, redondeando al céntimo. */
export function importeEnBase(
  importe: string | null,
  moneda: string | null,
  tipoCambio: string | null,
  monedaBase: string,
): string | null {
  if (importe === null) return null;
  if (moneda === null || moneda === monedaBase || tipoCambio === null) return importe;
  const [entero, decimales = ''] = tipoCambio.split('.');
  const tasa = BigInt(entero) * 1_000_000n + BigInt(decimales.padEnd(6, '0').slice(0, 6));
  return deCentimos(dividir(centimos(importe) * tasa, 1_000_000n));
}
