/** HU-027: cuánto de una orden se ha recibido. */
import { centimos, deCentimos, decimal } from '../../../shared/dinero';
import type { EstadoOrden, LineaOrden } from './orden';

/** Las órdenes que todavía esperan mercadería o servicios. */
export const ORDENES_POR_RECIBIR: readonly EstadoOrden[] = ['Emitida', 'Recibida parcial'];

export interface Recibido {
  numero: number;
  cantidad: string;
  /** Solo en bienes inventariables, junto con su almacén. */
  productoId?: string | null;
  almacenId?: string | null;
}

export interface LineaRecibida {
  numero: number;
  descripcion: string;
  cantidad: string;
  productoId: string | null;
  almacenId: string | null;
}

export interface Resultado {
  lineas: LineaRecibida[];
  /** Cuánto queda recibido en total en cada línea de la orden afectada. */
  acumulado: Map<number, string>;
  estado: 'Recibida parcial' | 'Recibida completa';
}

export const porRecibir = (linea: LineaOrden): string =>
  deCentimos(centimos(linea.cantidad) - centimos(linea.recibida));

/** CA1: sin superar lo pendiente de cada línea. Devuelve el motivo del rechazo si no se puede. */
export function recibir(lineasOrden: LineaOrden[], recibidas: Recibido[]): Resultado | string {
  if (recibidas.length === 0) return 'Indique al menos una cantidad recibida.';
  const lineas: LineaRecibida[] = [];
  const acumulado = new Map<number, string>();
  for (const recibida of recibidas) {
    const linea = lineasOrden.find((l) => l.numero === recibida.numero);
    const donde = `Línea ${recibida.numero}:`;
    if (!linea) return `${donde} no existe en la orden.`;
    if (acumulado.has(linea.numero)) return `${donde} está repetida.`;
    const cantidad = decimal(recibida.cantidad, 2);
    if (cantidad === null || Number(cantidad) <= 0) return `${donde} la cantidad es mayor que 0.`;
    if (centimos(cantidad) > centimos(porRecibir(linea))) {
      return `${donde} "${linea.descripcion}" tiene ${porRecibir(linea)} por recibir.`;
    }
    const productoId = recibida.productoId || null;
    const almacenId = recibida.almacenId || null;
    if (productoId && linea.clase !== 'bien') return `${donde} un servicio no entra al almacén.`;
    if (Boolean(productoId) !== Boolean(almacenId)) {
      return `${donde} para ingresar al almacén indique el producto y el almacén.`;
    }
    acumulado.set(linea.numero, deCentimos(centimos(linea.recibida) + centimos(cantidad)));
    lineas.push({
      numero: linea.numero,
      descripcion: linea.descripcion,
      cantidad,
      productoId,
      almacenId,
    });
  }
  const completa = lineasOrden.every(
    (l) => centimos(acumulado.get(l.numero) ?? l.recibida) >= centimos(l.cantidad),
  );
  return { lineas, acumulado, estado: completa ? 'Recibida completa' : 'Recibida parcial' };
}
