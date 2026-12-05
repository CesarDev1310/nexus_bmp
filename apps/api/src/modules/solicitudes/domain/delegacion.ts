/** HU-059: delegación por ausencia. Los días son los de la zona horaria de la empresa. */
import { diasEntre } from '../../../shared/fechas';

export const MAXIMO_DIAS_DELEGACION = 90;

export interface Delegacion {
  id: string;
  titularId: string;
  delegadoId: string;
  /** `AAAA-MM-DD`, ambos incluidos (CA4). */
  desde: string;
  hasta: string;
  fechaCreacion: Date;
  anuladaEn: Date | null;
}

export type Periodo = Pick<Delegacion, 'titularId' | 'delegadoId' | 'desde' | 'hasta'>;

export const vigente = (d: Delegacion, hoy: string): boolean =>
  d.anuladaEn === null && d.desde <= hoy && hoy <= d.hasta;

export function periodoInvalido(
  nueva: Periodo,
  hoy: string,
): { campo: string; mensaje: string } | null {
  if (nueva.titularId === nueva.delegadoId) {
    return { campo: 'delegadoId', mensaje: 'Elija a otra persona.' };
  }
  if (nueva.desde < hoy) return { campo: 'desde', mensaje: 'El inicio no puede ser pasado.' };
  if (nueva.hasta < nueva.desde) {
    return { campo: 'hasta', mensaje: 'El fin no puede ser anterior al inicio.' };
  }
  // CA1: contando ambos extremos.
  if (diasEntre(nueva.desde, nueva.hasta) + 1 > MAXIMO_DIAS_DELEGACION) {
    return { campo: 'hasta', mensaje: `Delegue como máximo ${MAXIMO_DIAS_DELEGACION} días.` };
  }
  return null;
}

/** CA2: sin cadenas, ciclos ni dos delegados a la vez. */
export function conflicto(nueva: Periodo, existentes: Delegacion[]): string | null {
  const cruzadas = existentes.filter(
    (d) => d.anuladaEn === null && d.desde <= nueva.hasta && nueva.desde <= d.hasta,
  );
  if (cruzadas.some((d) => d.titularId === nueva.titularId)) {
    return 'Ya tiene una delegación en esas fechas.';
  }
  if (cruzadas.some((d) => d.titularId === nueva.delegadoId)) {
    return 'Esa persona delegó en esas fechas: no se admiten cadenas.';
  }
  if (cruzadas.some((d) => d.delegadoId === nueva.titularId)) {
    return 'Usted es delegado de otra persona en esas fechas: no se admiten cadenas.';
  }
  return null;
}

/** Quién decide hoy en lugar de cada aprobador asignado. */
export interface Efectivo {
  usuarioId: string;
  /** El titular representado, si decide un delegado. */
  enNombreDe: string | null;
  delegacionId: string | null;
}

/**
 * La etapa pasa al delegado mientras dure la delegación. Si el delegado no puede decidirla
 * (CA3), la conserva el titular.
 */
export function efectivos(
  aprobadores: string[],
  vigentes: Delegacion[],
  puede: (delegadoId: string) => boolean,
): Efectivo[] {
  const resultado = new Map<string, Efectivo>();
  for (const aprobador of aprobadores) {
    const d = vigentes.find((x) => x.titularId === aprobador && puede(x.delegadoId));
    const usuarioId = d?.delegadoId ?? aprobador;
    // Quien además es aprobador por sí mismo decide en su propio nombre.
    if (d && resultado.has(usuarioId)) continue;
    resultado.set(usuarioId, {
      usuarioId,
      enNombreDe: d ? aprobador : null,
      delegacionId: d?.id ?? null,
    });
  }
  return [...resultado.values()];
}
