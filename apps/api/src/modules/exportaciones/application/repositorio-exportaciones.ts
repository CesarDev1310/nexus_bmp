import type { Transaccion } from '../../../shared/base-de-datos';

export interface Exportacion {
  id: string;
  usuarioId: string;
  /** Qué se exporta: el nombre con que lo registró su módulo. */
  origen: string;
  formato: 'csv' | 'xlsx';
  filtro: Record<string, unknown>;
  estado: 'Pendiente' | 'Lista' | 'Fallida';
  filas: number | null;
  clave: string | null;
  intentos: number;
  fechaCreacion: Date;
}

export abstract class RepositorioExportaciones {
  abstract insertar(trx: Transaccion, empresaId: string, exportacion: Exportacion): Promise<void>;
  abstract buscar(trx: Transaccion, id: string): Promise<Exportacion | null>;
  abstract reclamar(trx: Transaccion, ahora: Date, reservaHasta: Date): Promise<Exportacion | null>;
  abstract actualizar(
    trx: Transaccion,
    id: string,
    cambios: Partial<Pick<Exportacion, 'estado' | 'filas' | 'clave' | 'intentos'>>,
  ): Promise<void>;
  abstract resumenCola(trx: Transaccion): Promise<{ pendientes: number; fallidos: number }>;
}
