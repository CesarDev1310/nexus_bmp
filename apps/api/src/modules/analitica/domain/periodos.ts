/** HU-066 CA1: meses (`AAAA-MM`) agrupados por mes o por trimestre. */

export const AGRUPACIONES = ['mes', 'trimestre'] as const;
export type Agrupacion = (typeof AGRUPACIONES)[number];

export const MAXIMO_MESES = 24;

export interface Periodo {
  clave: string;
  etiqueta: string;
  /** Solo los que caen dentro del rango pedido. */
  meses: string[];
}

const NOMBRES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'set',
  'oct',
  'nov',
  'dic',
];

const indice = (mes: string): number => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1;

const deIndice = (n: number): string =>
  `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;

export const sumarMeses = (mes: string, cuantos: number): string => deIndice(indice(mes) + cuantos);

/** Cuántos meses abarca el rango; 0 o menos si está al revés. */
export const amplitudEnMeses = (desde: string, hasta: string): number =>
  indice(hasta) - indice(desde) + 1;

export function ultimoDia(mes: string): string {
  const [anio, numero] = mes.split('-').map(Number);
  return `${mes}-${new Date(Date.UTC(anio, numero, 0)).getUTCDate()}`;
}

export function periodos(desde: string, hasta: string, agrupacion: Agrupacion): Periodo[] {
  const lista: Periodo[] = [];
  for (let n = indice(desde); n <= indice(hasta); n++) {
    const mes = deIndice(n);
    const anio = mes.slice(0, 4);
    const numero = Number(mes.slice(5, 7));
    const trimestre = Math.ceil(numero / 3);
    const clave = agrupacion === 'mes' ? mes : `${anio}-T${trimestre}`;
    const etiqueta =
      agrupacion === 'mes' ? `${NOMBRES[numero - 1]} ${anio}` : `T${trimestre} ${anio}`;
    const ultimo = lista.at(-1);
    if (ultimo?.clave === clave) ultimo.meses.push(mes);
    else lista.push({ clave, etiqueta, meses: [mes] });
  }
  return lista;
}
