/** HU-043: tiempos de decisión y cumplimiento de plazos. */
import type { EstadoEtapa } from './solicitud';

export interface EtapaMedida {
  tipoId: string;
  areaId: string | null;
  estado: EstadoEtapa;
  aprobadores: string[];
  decididoPor: string | null;
  inicio: Date;
  decididoEn: Date | null;
  venceEn: Date | null;
  /** Tiempo que la empresa estuvo suspendida mientras la etapa seguía abierta. */
  pausadoMs: number;
}

export interface Indicador {
  decididas: number;
  promedioHoras: number | null;
  medianaHoras: number | null;
  /** Etapas decididas dentro de su plazo. */
  enPlazo: number;
  /** Denominador: decididas con plazo más pendientes ya vencidas. */
  medibles: number;
  /** De 0 a 1; nulo es "sin información". */
  cumplimiento: number | null;
}

const horas = (ms: number): number => Math.round((ms / 3_600_000) * 10) / 10;

export function mediana(ordenados: number[]): number | null {
  if (ordenados.length === 0) return null;
  const medio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[medio] : (ordenados[medio - 1] + ordenados[medio]) / 2;
}

export function indicador(etapas: EtapaMedida[], ahora: Date): Indicador {
  const duraciones: number[] = [];
  let enPlazo = 0;
  let medibles = 0;
  for (const etapa of etapas) {
    if (etapa.decididoEn) {
      duraciones.push(etapa.decididoEn.getTime() - etapa.inicio.getTime() - etapa.pausadoMs);
      if (etapa.venceEn) {
        medibles += 1;
        if (etapa.decididoEn <= etapa.venceEn) enPlazo += 1;
      }
    } else if (etapa.estado === 'Activa' && etapa.venceEn && etapa.venceEn < ahora) {
      medibles += 1;
    }
  }
  duraciones.sort((a, b) => a - b);
  const total = duraciones.reduce((suma, d) => suma + d, 0);
  const media = mediana(duraciones);
  return {
    decididas: duraciones.length,
    promedioHoras: duraciones.length ? horas(total / duraciones.length) : null,
    medianaHoras: media === null ? null : horas(media),
    enPlazo,
    medibles,
    cumplimiento: medibles ? enPlazo / medibles : null,
  };
}

/** Un indicador por clave; una etapa puede contar para varias (varios aprobadores). */
export function agrupar(
  etapas: EtapaMedida[],
  claves: (etapa: EtapaMedida) => (string | null)[],
  ahora: Date,
): { id: string | null; indicador: Indicador }[] {
  const grupos = new Map<string | null, EtapaMedida[]>();
  for (const etapa of etapas) {
    for (const clave of claves(etapa)) {
      grupos.set(clave, [...(grupos.get(clave) ?? []), etapa]);
    }
  }
  return [...grupos]
    .map(([id, lista]) => ({ id, indicador: indicador(lista, ahora) }))
    .filter((g) => g.indicador.decididas > 0 || g.indicador.medibles > 0);
}

/** A quién se atribuye: quien decidió o, si sigue pendiente, los asignados. */
export const aprobadoresDe = (etapa: EtapaMedida): string[] =>
  etapa.decididoPor ? [etapa.decididoPor] : etapa.aprobadores;
