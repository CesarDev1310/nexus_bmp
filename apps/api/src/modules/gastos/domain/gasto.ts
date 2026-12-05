/** HU-031 y HU-062: el gasto visto desde la solicitud que lo tramita (sección 4.2). */
import { importeEnBase } from '../../../shared/dinero';

export const ESTADOS_GASTO = [
  'Borrador',
  'En revisión',
  'Observado',
  'Aprobado',
  'Rechazado',
  'Anulado',
] as const;
export type EstadoGasto = (typeof ESTADOS_GASTO)[number];

/** Sección 2.2, "procesos abiertos". */
export const GASTOS_ABIERTOS: readonly EstadoGasto[] = ['Borrador', 'En revisión', 'Observado'];

const ESTADOS: Record<string, EstadoGasto> = {
  Borrador: 'Borrador',
  'En revisión': 'En revisión',
  Observada: 'Observado',
  Aprobada: 'Aprobado',
  Rechazada: 'Rechazado',
  Cancelada: 'Anulado',
};

/** Un gasto no se cierra: cualquier otro estado de solicitud es un error de programación. */
export function estadoDeGasto(estadoSolicitud: string): EstadoGasto {
  const estado = ESTADOS[estadoSolicitud];
  if (!estado) throw new Error(`estado de gasto desconocido: ${estadoSolicitud}`);
  return estado;
}

export interface DatosGasto {
  fecha: string | null;
  categoriaId: string | null;
  areaId: string | null;
  centroCostoId: string | null;
  proveedor: string | null;
  numeroComprobante: string | null;
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  importeBase: string | null;
}

const texto = (valor: unknown): string | null =>
  typeof valor === 'string' && valor.trim() !== '' ? valor.trim().slice(0, 150) : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (valor: unknown): string | null =>
  typeof valor === 'string' && UUID.test(valor) ? valor : null;

const dia = (valor: unknown): string | null => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor) ? valor : null;
};

const numero = (valor: unknown, enteros: number, decimales: number): string | null => {
  const t = typeof valor === 'number' ? String(valor) : typeof valor === 'string' ? valor : '';
  return new RegExp(`^\\d{1,${enteros}}(\\.\\d{1,${decimales}})?$`).test(t.trim())
    ? t.trim()
    : null;
};

/**
 * Lo que se puede leer de los valores del formulario. Un borrador puede estar incompleto o mal
 * escrito: lo que no se entiende queda vacío.
 */
export function leerGasto(valores: Record<string, unknown>, monedaBase: string): DatosGasto {
  const dato = (valores.importe ?? {}) as Record<string, unknown>;
  const importe = numero(dato.monto, 13, 2);
  const escrita = typeof dato.moneda === 'string' && dato.moneda ? dato.moneda : monedaBase;
  const moneda = /^[A-Z]{3}$/.test(escrita) ? escrita : null;
  const tipoCambio = moneda === monedaBase ? null : numero(dato.tipoCambio, 12, 6);
  const calculable =
    importe !== null && moneda !== null && (moneda === monedaBase || tipoCambio !== null);
  const enBase = calculable ? importeEnBase(importe, moneda, tipoCambio, monedaBase) : null;
  return {
    fecha: dia(valores.fecha),
    categoriaId: uuid(valores.categoria),
    areaId: uuid(valores.area),
    centroCostoId: uuid(valores.centro_costo),
    proveedor: texto(valores.proveedor),
    numeroComprobante: texto(valores.comprobante),
    importe,
    moneda,
    tipoCambio,
    importeBase: enBase !== null && enBase.length <= 19 ? enBase : null,
  };
}
