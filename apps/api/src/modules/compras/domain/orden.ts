/** HU-025: órdenes de compra y cuánto consumen de lo aprobado. */
import { centimos, deCentimos, decimal, sumar, totalDeLinea } from '../../../shared/dinero';

export const ESTADOS_ORDEN = [
  'Borrador',
  'Emitida',
  'Recibida parcial',
  'Recibida completa',
  'Anulada',
  'Cerrada con saldo pendiente',
] as const;
export type EstadoOrden = (typeof ESTADOS_ORDEN)[number];

/** Sección 2.2: lo que impide deshabilitar el módulo. */
export const ORDENES_ABIERTAS: readonly EstadoOrden[] = ['Borrador', 'Emitida', 'Recibida parcial'];

export interface LineaOrden {
  /** La línea de la solicitud a la que se imputa. */
  lineaSolicitud: string;
  numero: number;
  clase: 'bien' | 'servicio';
  descripcion: string;
  unidad: string;
  cantidad: string;
  precio: string;
  tasa: string;
  recibida: string;
}

export interface Orden {
  id: string;
  codigo: string;
  solicitudId: string;
  proveedorId: string;
  estado: EstadoOrden;
  moneda: string;
  tipoCambio: string | null;
  total: string;
  totalBase: string;
  observaciones: string;
  motivo: string | null;
  emitidaEn: Date | null;
  creadoPor: string;
  fechaCreacion: Date;
  version: number;
}

export type OrdenConLineas = Orden & { lineas: LineaOrden[] };

/** Lo que ordena de una línea la persona; el resto sale de la solicitud aprobada. */
export interface Pedido {
  lineaSolicitud: string;
  cantidad: string;
  precio?: string;
  tasa?: string;
}

export interface LineaAprobada {
  id: string;
  clase: 'bien' | 'servicio';
  descripcion: string;
  unidad: string;
  cantidad: string;
  precio: string;
  tasa: string;
}

type Consumo = Pick<OrdenConLineas, 'estado' | 'lineas'>;

/** CA7: suma toda orden no anulada; la cerrada con saldo, solo por lo recibido. */
const cantidadQueConsume = (estado: EstadoOrden, linea: LineaOrden): string =>
  estado === 'Anulada'
    ? '0.00'
    : estado === 'Cerrada con saldo pendiente'
      ? linea.recibida
      : linea.cantidad;

export function comprometido(ordenes: Consumo[]): Map<string, bigint> {
  const porLinea = new Map<string, bigint>();
  for (const orden of ordenes) {
    for (const linea of orden.lineas) {
      const antes = porLinea.get(linea.lineaSolicitud) ?? 0n;
      porLinea.set(linea.lineaSolicitud, antes + centimos(cantidadQueConsume(orden.estado, linea)));
    }
  }
  return porLinea;
}

/** Lo que queda por ordenar de cada línea aprobada. */
export function pendientes(aprobadas: LineaAprobada[], ordenes: Consumo[]): Map<string, string> {
  const usado = comprometido(ordenes);
  return new Map(
    aprobadas.map((linea) => {
      const queda = centimos(linea.cantidad) - (usado.get(linea.id) ?? 0n);
      return [linea.id, deCentimos(queda > 0n ? queda : 0n)];
    }),
  );
}

/**
 * CA1: convierte el pedido en líneas de orden sin superar lo que queda de cada línea aprobada.
 * Devuelve el motivo del rechazo si no se puede.
 */
export function armarLineas(
  pedidos: Pedido[],
  aprobadas: LineaAprobada[],
  otras: Consumo[],
): LineaOrden[] | string {
  if (pedidos.length === 0) return 'Agregue al menos una línea.';
  const queda = pendientes(aprobadas, otras);
  const usadas = new Set<string>();
  const lineas: LineaOrden[] = [];
  for (const [indice, pedido] of pedidos.entries()) {
    const aprobada = aprobadas.find((l) => l.id === pedido.lineaSolicitud);
    const donde = `Línea ${indice + 1}:`;
    if (!aprobada) return `${donde} no corresponde a la solicitud.`;
    if (usadas.has(aprobada.id)) return `${donde} está repetida.`;
    usadas.add(aprobada.id);
    const cantidad = decimal(pedido.cantidad, 2);
    if (cantidad === null || Number(cantidad) <= 0) return `${donde} la cantidad es mayor que 0.`;
    const precio = decimal(pedido.precio ?? aprobada.precio, 2);
    if (precio === null || Number(precio) < 0) return `${donde} el precio no puede ser negativo.`;
    const tasa = decimal(pedido.tasa ?? aprobada.tasa, 2);
    if (tasa === null || Number(tasa) < 0 || Number(tasa) > 100) {
      return `${donde} la tasa de impuesto va de 0 a 100.`;
    }
    const disponible = queda.get(aprobada.id) as string;
    if (centimos(cantidad) > centimos(disponible)) {
      return `${donde} "${aprobada.descripcion}" admite como máximo ${disponible}.`;
    }
    lineas.push({
      lineaSolicitud: aprobada.id,
      numero: indice + 1,
      clase: aprobada.clase,
      descripcion: aprobada.descripcion,
      unidad: aprobada.unidad,
      cantidad,
      precio,
      tasa,
      recibida: '0.00',
    });
  }
  return lineas;
}

export const totalDeOrden = (lineas: LineaOrden[]): string =>
  sumar(lineas.map((l) => totalDeLinea(l.cantidad, l.precio, l.tasa)));

/** Cuánto de lo aprobado ocupa una orden, en moneda base (CA3 y CA7). */
export function consumoEnBase(orden: OrdenConLineas): bigint {
  if (orden.estado === 'Anulada') return 0n;
  if (orden.estado !== 'Cerrada con saldo pendiente') return centimos(orden.totalBase);
  const total = centimos(orden.total);
  if (total === 0n) return 0n;
  const recibido = centimos(
    sumar(orden.lineas.map((l) => totalDeLinea(l.recibida, l.precio, l.tasa))),
  );
  return (centimos(orden.totalBase) * recibido + total / 2n) / total;
}

/** CA3: el máximo es lo aprobado más la tolerancia, en moneda base. */
export function superaLoAprobado(
  ordenes: OrdenConLineas[],
  aprobadoBase: string,
  tolerancia: string,
): boolean {
  const suma = ordenes.reduce((total, orden) => total + consumoEnBase(orden), 0n);
  // La tolerancia tiene 2 decimales: se compara en diezmilésimas para no redondear.
  return suma * 10_000n > centimos(aprobadoBase) * (10_000n + centimos(tolerancia));
}

export const sePuedeAnular = (orden: OrdenConLineas): boolean =>
  (orden.estado === 'Borrador' || orden.estado === 'Emitida') &&
  orden.lineas.every((l) => Number(l.recibida) === 0);
