/** HU-026: cotizaciones y su comparación en moneda base. */
import { centimos } from '../../../shared/dinero';

export const ESTADOS_COTIZACION = ['Solicitada', 'Recibida', 'Elegida'] as const;
export type EstadoCotizacion = (typeof ESTADOS_COTIZACION)[number];

export interface Cotizacion {
  id: string;
  solicitudId: string;
  proveedorId: string;
  estado: EstadoCotizacion;
  /** Vacíos mientras el proveedor no responda. */
  precio: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  precioBase: string | null;
  plazoDias: number | null;
  condiciones: string;
  /** `AAAA-MM-DD`. */
  vigenteHasta: string | null;
  justificacion: string | null;
  solicitadaEn: Date;
  creadoPor: string;
  version: number;
}

/** Vale hasta el último día de su vigencia, inclusive. */
export const vencida = (cotizacion: Pick<Cotizacion, 'vigenteHasta'>, hoy: string): boolean =>
  cotizacion.vigenteHasta !== null && cotizacion.vigenteHasta < hoy;

type Comparable = Pick<Cotizacion, 'id' | 'estado' | 'precioBase' | 'plazoDias' | 'vigenteHasta'>;

export interface Comparacion {
  /** CA2: se compara desde 2 cotizaciones respondidas. */
  comparable: boolean;
  menorPrecio: Set<string>;
  menorPlazo: Set<string>;
}

const respondida = (c: Comparable): boolean => c.estado !== 'Solicitada';

/** Las que todavía pueden elegirse. */
const vigentes = <T extends Comparable>(cotizaciones: T[], hoy: string): T[] =>
  cotizaciones.filter((c) => respondida(c) && !vencida(c, hoy));

const minimo = (valores: bigint[]): bigint | null =>
  valores.reduce<bigint | null>((menor, v) => (menor === null || v < menor ? v : menor), null);

/** CA2: resalta el menor precio y el menor plazo, con todos sus empates. Las vencidas no entran. */
export function comparar(cotizaciones: Comparable[], hoy: string): Comparacion {
  const comparable = cotizaciones.filter(respondida).length >= 2;
  const candidatas = comparable ? vigentes(cotizaciones, hoy) : [];
  const precio = (c: Comparable) => centimos(c.precioBase as string);
  const plazo = (c: Comparable) => BigInt(c.plazoDias as number);
  const empatadas = (valor: (c: Comparable) => bigint) => {
    const menor = minimo(candidatas.map(valor));
    return new Set(candidatas.filter((c) => valor(c) === menor).map((c) => c.id));
  };
  return { comparable, menorPrecio: empatadas(precio), menorPlazo: empatadas(plazo) };
}

/** CA3: hace falta explicarlo si hay otra vigente más barata. */
export function exigeJustificacion(
  elegida: Comparable,
  cotizaciones: Comparable[],
  hoy: string,
): boolean {
  const menor = minimo(vigentes(cotizaciones, hoy).map((c) => centimos(c.precioBase as string)));
  return menor !== null && centimos(elegida.precioBase as string) > menor;
}
