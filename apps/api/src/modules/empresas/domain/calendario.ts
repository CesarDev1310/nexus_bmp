/**
 * HU-078: calendario laboral. Un día hábil son 24 horas de días laborables; los no laborables y
 * los feriados no consumen plazo.
 */
import { diaDeSemana, diaEn, inicioDelDia, sumarDias } from '../../../shared/fechas';

export const DIA_HABIL_MS = 24 * 3_600_000;
export const MAXIMO_FERIADOS = 200;

export interface Feriado {
  fecha: string;
  nombre: string;
}

export interface Calendario {
  /** 1 = lunes … 7 = domingo. */
  diasLaborables: number[];
  feriados: Feriado[];
  zonaHoraria: string;
}

export function calendarioInvalido(
  diasLaborables: number[],
  feriados: Feriado[],
): { campo: string; mensaje: string } | null {
  if (
    diasLaborables.length === 0 ||
    new Set(diasLaborables).size !== diasLaborables.length ||
    diasLaborables.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
  ) {
    return { campo: 'diasLaborables', mensaje: 'Marque al menos un día laborable.' };
  }
  if (feriados.length > MAXIMO_FERIADOS) {
    return { campo: 'feriados', mensaje: `Registre como máximo ${MAXIMO_FERIADOS} feriados.` };
  }
  if (new Set(feriados.map((f) => f.fecha)).size !== feriados.length) {
    return { campo: 'feriados', mensaje: 'Hay un feriado repetido.' };
  }
  return null;
}

function esLaborable(dia: string, calendario: Calendario): boolean {
  return (
    calendario.diasLaborables.includes(diaDeSemana(dia)) &&
    !calendario.feriados.some((f) => f.fecha === dia)
  );
}

/** El instante en que se completan `duracion` milisegundos hábiles contados desde `inicio`. */
export function sumarHabil(inicio: Date, duracion: number, calendario: Calendario): Date {
  let restante = duracion;
  let desde = inicio.getTime();
  let dia = diaEn(calendario.zonaHoraria, inicio);
  // Con al menos un día laborable por semana y feriados acotados, siempre termina.
  for (;;) {
    const fin = inicioDelDia(sumarDias(dia, 1), calendario.zonaHoraria).getTime();
    if (esLaborable(dia, calendario)) {
      const disponible = fin - desde;
      if (restante <= disponible) return new Date(desde + restante);
      restante -= disponible;
    }
    desde = fin;
    dia = sumarDias(dia, 1);
  }
}

/** Milisegundos hábiles entre dos instantes. */
export function tiempoHabil(desde: Date, hasta: Date, calendario: Calendario): number {
  let total = 0;
  let cursor = desde.getTime();
  let dia = diaEn(calendario.zonaHoraria, desde);
  while (cursor < hasta.getTime()) {
    const fin = inicioDelDia(sumarDias(dia, 1), calendario.zonaHoraria).getTime();
    if (esLaborable(dia, calendario)) total += Math.min(fin, hasta.getTime()) - cursor;
    cursor = fin;
    dia = sumarDias(dia, 1);
  }
  return total;
}
