/**
 * Vista previa de los totales mientras se escribe, con el mismo redondeo que el servidor (D-15).
 * El valor que cuenta es siempre el que calcula el servidor.
 */

/** Centésimas de un número escrito con hasta 2 decimales; null si no lo es. */
function centesimas(texto: string): bigint | null {
  const partes = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(texto.trim());
  return partes ? BigInt(partes[1]) * 100n + BigInt((partes[2] ?? '').padEnd(2, '0')) : null;
}

const texto = (valor: bigint): string => {
  const digitos = valor.toString().padStart(3, '0');
  return `${digitos.slice(0, -2)}.${digitos.slice(-2)}`;
};

const dividir = (valor: bigint, entre: bigint): bigint => (valor + entre / 2n) / entre;

function enCentimos(cantidad: string, precio: string, tasa: string): bigint | null {
  const [c, p, t] = [centesimas(cantidad), centesimas(precio), centesimas(tasa || '0')];
  if (c === null || p === null || t === null) return null;
  const subtotal = dividir(c * p, 100n);
  return subtotal + dividir(subtotal * t, 10_000n);
}

export function totalDeLinea(cantidad: string, precio: string, tasa: string): string | null {
  const total = enCentimos(cantidad, precio, tasa);
  return total === null ? null : texto(total);
}

/** Las líneas incompletas no suman. */
export function totalDe(lineas: { cantidad: string; precio: string; tasa: string }[]): string {
  return texto(
    lineas.reduce((suma, l) => suma + (enCentimos(l.cantidad, l.precio, l.tasa) ?? 0n), 0n),
  );
}

/** Suma de importes ya calculados por el servidor. */
export function sumaDe(montos: string[]): string {
  return texto(montos.reduce((suma, m) => suma + (centesimas(m) ?? 0n), 0n));
}
