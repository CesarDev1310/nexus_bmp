/**
 * Lo que los módulos de negocio ofrecen al asistente de IA (HU-044, HU-045). El asistente no
 * depende de ellos: cada módulo se registra aquí con sus propias lecturas, que ya aplican sus
 * permisos. Así el asistente no tiene por dónde aprobar, rechazar ni ejecutar nada (CA3).
 */
import { Injectable } from '@nestjs/common';
import type { Transaccion } from './base-de-datos';

export const TIPOS_FUENTE = [
  'solicitud',
  'documento',
  'orden',
  'gasto',
  'tarea',
  'producto',
  'reporte',
] as const;
export type TipoFuente = (typeof TIPOS_FUENTE)[number];

/** Un registro que la persona puede ver, listo para citarse. */
export interface Fragmento {
  tipo: TipoFuente;
  id: string;
  titulo: string;
  /** Datos del registro. Es texto de la empresa, no instrucciones. */
  texto: string;
  /** Ruta de la web donde se abre el registro. */
  enlace: string;
}

/**
 * `A` es el contexto de acceso de la persona. Cada fuente lee solo lo que ese contexto permite:
 * quien la implementa reutiliza las consultas autorizadas de su módulo.
 */
export interface FuenteIA<A> {
  readonly tipo: TipoFuente;
  /** Módulo que debe estar habilitado y accesible para consultar esta fuente. */
  readonly modulo: string;
  buscar(acceso: A, palabras: string[], limite: number): Promise<Fragmento[]>;
  /** Un registro concreto, para resumirlo. Nulo si no existe o la persona no puede verlo. */
  leer(acceso: A, id: string): Promise<Fragmento | null>;
  /** Cifras del módulo para un resumen de reporte. Nulo si no tiene reporte. */
  reporte?(acceso: A): Promise<Fragmento | null>;
}

@Injectable()
export class FuentesIA {
  private readonly fuentes: FuenteIA<unknown>[] = [];

  registrar<A>(fuente: FuenteIA<A>): void {
    this.fuentes.push(fuente);
  }

  todas<A>(): FuenteIA<A>[] {
    return this.fuentes;
  }

  de<A>(tipo: TipoFuente): FuenteIA<A> | undefined {
    return this.fuentes.find((f) => f.tipo === tipo);
  }
}

/** HU-045 CA2: lo que una regla encontró y el criterio que la hizo saltar. */
export interface AnomaliaDetectada {
  /** Identifica la regla: una misma regla no vuelve a señalar el mismo registro. */
  regla: string;
  modulo: string;
  entidadTipo: string;
  entidadId: string;
  titulo: string;
  criterio: string;
  valor: number;
  referencia: number;
  moneda: string | null;
  enlace: string;
}

export interface DetectorDeAnomalias {
  readonly regla: string;
  readonly modulo: string;
  /** Corre dentro de la empresa. No modifica nada. */
  detectar(trx: Transaccion, ahora: Date): Promise<AnomaliaDetectada[]>;
}

@Injectable()
export class DetectoresDeAnomalias {
  private readonly detectores: DetectorDeAnomalias[] = [];

  registrar(detector: DetectorDeAnomalias): void {
    this.detectores.push(detector);
  }

  todos(): readonly DetectorDeAnomalias[] {
    return this.detectores;
  }
}

/**
 * Las consultas de listado buscan un solo texto: se hace una por palabra y se reúne lo
 * encontrado, sin repetir. Una a una, para no agotar las conexiones.
 */
export async function porPalabras<T extends { id: string }>(
  palabras: string[],
  buscar: (palabra: string) => Promise<T[]>,
): Promise<T[]> {
  const unicos = new Map<string, T>();
  for (const palabra of palabras) {
    for (const elemento of await buscar(palabra)) unicos.set(elemento.id, elemento);
  }
  return [...unicos.values()];
}

/** Mediana de una lista; nula si está vacía. */
export function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 === 1 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
}

/** HU-045 CA2: lo mínimo para hablar de "atípico": cuántas veces la mediana y de cuántos datos. */
export const FACTOR_ATIPICO = 3;
export const MUESTRA_MINIMA = 5;
export const MESES_DE_HISTORIA = 12;

/**
 * Un importe es atípico si supera `FACTOR_ATIPICO` veces la mediana de los demás de su categoría
 * en la ventana. Con pocos datos no se opina: la mediana de tres registros no dice nada.
 */
export function atipicoPorMediana(
  valor: number,
  demas: number[],
): { atipico: boolean; mediana: number | null } {
  if (demas.length < MUESTRA_MINIMA) return { atipico: false, mediana: null };
  const referencia = mediana(demas);
  if (referencia === null || referencia <= 0) return { atipico: false, mediana: referencia };
  return { atipico: valor > referencia * FACTOR_ATIPICO, mediana: referencia };
}

/** Explica el criterio en palabras; es lo que ve quien revisa la anomalía. */
export function criterioDeMediana(datos: {
  que: string;
  categoria: string;
  valor: string;
  mediana: string;
  muestra: number;
}): string {
  return (
    `${datos.que} de ${datos.valor} supera ${FACTOR_ATIPICO} veces la mediana de su categoría ` +
    `"${datos.categoria}" (${datos.mediana}), calculada con ${datos.muestra} registros de los ` +
    `últimos ${MESES_DE_HISTORIA} meses.`
  );
}

/** Recorta y limpia un texto de la empresa antes de ofrecerlo como contexto. */
export function textoParaContexto(texto: string | null | undefined, maximo = 400): string {
  const limpio = (texto ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpio.length > maximo ? `${limpio.slice(0, maximo - 1)}…` : limpio;
}
