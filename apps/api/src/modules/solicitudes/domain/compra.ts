/** HU-024: la solicitud de compra es un tipo del sistema con formulario fijo. */
import { randomUUID } from 'node:crypto';
import { centimos, decimal, sumar, totalDeLinea } from '../../../shared/dinero';

export const MAXIMO_LINEAS = 200;

export const CLASES_LINEA = ['bien', 'servicio'] as const;
export type ClaseLinea = (typeof CLASES_LINEA)[number];

export interface LineaCompra {
  /** Estable entre versiones del contenido: las órdenes se imputan a ella. */
  id: string;
  clase: ClaseLinea;
  descripcion: string;
  cantidad: string;
  unidad: string;
  precio: string;
  /** Tasa de impuesto informativa, en porcentaje (D-15). */
  tasa: string;
  total: string;
}

const MAXIMO_TOTAL = 10n ** 16n * 100n;
const ID = /^[0-9a-f-]{36}$/i;

const texto = (valor: unknown, maximo: number): string | null => {
  if (typeof valor !== 'string') return null;
  const recortado = valor.trim();
  return recortado && [...recortado].length <= maximo ? recortado : null;
};

/** CA2 y CA3: devuelve las líneas normalizadas y con total, o el motivo del rechazo. */
export function revisarLineas(valor: unknown): LineaCompra[] | string {
  if (!Array.isArray(valor) || valor.length === 0) return 'Agregue al menos una línea.';
  if (valor.length > MAXIMO_LINEAS) return `Se admiten hasta ${MAXIMO_LINEAS} líneas.`;
  const lineas: LineaCompra[] = [];
  const usados = new Set<string>();
  for (const [indice, dato] of valor.entries()) {
    const d = (dato ?? {}) as Record<string, unknown>;
    const donde = `Línea ${indice + 1}:`;
    const clase = CLASES_LINEA.find((c) => c === d.clase);
    if (!clase) return `${donde} indique si es un bien o un servicio.`;
    const descripcion = texto(d.descripcion, 2000);
    if (!descripcion) return `${donde} describa lo que se compra.`;
    const unidad = texto(d.unidad, 30);
    if (!unidad) return `${donde} indique la unidad.`;
    const cantidad = decimal(d.cantidad, 2);
    if (cantidad === null || Number(cantidad) <= 0) return `${donde} la cantidad es mayor que 0.`;
    const precio = decimal(d.precio, 2);
    if (precio === null || Number(precio) < 0) return `${donde} el precio no puede ser negativo.`;
    const tasa = decimal(d.tasa === undefined || d.tasa === '' ? '0' : d.tasa, 2);
    if (tasa === null || Number(tasa) < 0 || Number(tasa) > 100) {
      return `${donde} la tasa de impuesto va de 0 a 100.`;
    }
    const total = totalDeLinea(cantidad, precio, tasa);
    if (centimos(total) >= MAXIMO_TOTAL) return `${donde} el importe es demasiado grande.`;
    const propio = typeof d.id === 'string' && ID.test(d.id) && !usados.has(d.id) ? d.id : null;
    const id = propio ?? randomUUID();
    usados.add(id);
    lineas.push({ id, clase, descripcion, cantidad, unidad, precio, tasa, total });
  }
  if (centimos(sumar(lineas.map((l) => l.total))) >= MAXIMO_TOTAL) {
    return 'El total es demasiado grande.';
  }
  return lineas;
}

/** El total de la persona se ignora: siempre sale de las líneas. */
export function conTotal(valores: Record<string, unknown>): Record<string, unknown> {
  const lineas = revisarLineas(valores.lineas);
  if (typeof lineas === 'string') return valores;
  const total = (valores.total ?? {}) as Record<string, unknown>;
  return { ...valores, total: { ...total, monto: sumar(lineas.map((l) => l.total)) } };
}
