/** Flujos de aprobación y resolución de aprobadores (HU-019, HU-013, HU-060 y HU-078). */
import { centimos } from '../../../shared/dinero';

export const TIPOS_APROBADOR = ['usuario', 'rol', 'jefe_area', 'jefe_superior'] as const;
export type TipoAprobador = (typeof TIPOS_APROBADOR)[number];

/** HU-060 CA1. */
export const MAXIMO_ETAPAS = 5;
export const MAXIMO_RUTAS = 10;
export const PLAZO_MAXIMO_HORAS = 720;
export const PLAZO_MAXIMO_DIAS = 30;

export interface DefinicionEtapa {
  tipo: TipoAprobador;
  usuarioId?: string | null;
  rolId?: string | null;
  /** Solo para `rol`: al área del solicitante o a toda la empresa. */
  ambito?: 'area' | 'empresa' | null;
  /** Horas calendario (HU-022 CA1). */
  plazoHoras?: number | null;
  /** Días hábiles del calendario de la empresa (HU-078); excluye a las horas. */
  plazoDias?: number | null;
}

export type Origen = TipoAprobador | 'escalado' | 'respaldo' | 'reasignacion' | 'sin_aprobador';

export interface Resolucion {
  aprobadores: string[];
  origen: Origen;
}

export interface Candidatos {
  tipo: TipoAprobador;
  /** Para `usuario` y `rol`. */
  directos: string[];
  /** Jefes desde el área del solicitante hacia la raíz; null donde no hay jefe. */
  jefes: (string | null)[];
  respaldo: string | null;
  /** Elegible (D-23), distinto del solicitante y de quien decidió la etapa anterior. */
  valido: (usuarioId: string) => boolean;
}

/** HU-013 CA3 y CA4: etapa propia, jefes superiores, respaldo y, si nadie, sin aprobador. */
export function resolver({ tipo, directos, jefes, respaldo, valido }: Candidatos): Resolucion {
  const directo = directos.filter(valido);
  if (directo.length > 0) return { aprobadores: directo, origen: tipo };

  const desde = tipo === 'jefe_area' ? 0 : 1;
  for (let nivel = desde; nivel < jefes.length; nivel += 1) {
    const jefe = jefes[nivel];
    if (jefe && valido(jefe)) {
      const propio = nivel === desde && (tipo === 'jefe_area' || tipo === 'jefe_superior');
      return { aprobadores: [jefe], origen: propio ? tipo : 'escalado' };
    }
  }
  if (respaldo && valido(respaldo)) return { aprobadores: [respaldo], origen: 'respaldo' };
  return { aprobadores: [], origen: 'sin_aprobador' };
}

export function etapaInvalida(etapa: DefinicionEtapa): string | null {
  if (etapa.tipo === 'usuario' && !etapa.usuarioId) return 'Indique el usuario aprobador.';
  if (etapa.tipo === 'rol' && (!etapa.rolId || !etapa.ambito)) {
    return 'Indique el rol aprobador y su ámbito.';
  }
  const plazo = etapa.plazoHoras;
  if (
    plazo !== null &&
    plazo !== undefined &&
    (!Number.isInteger(plazo) || plazo < 1 || plazo > PLAZO_MAXIMO_HORAS)
  ) {
    return `El plazo va de 1 a ${PLAZO_MAXIMO_HORAS} horas.`;
  }
  const dias = etapa.plazoDias;
  if (dias !== null && dias !== undefined) {
    if (plazo !== null && plazo !== undefined) {
      return 'Indique el plazo en horas o en días hábiles, no en ambos.';
    }
    if (!Number.isInteger(dias) || dias < 1 || dias > PLAZO_MAXIMO_DIAS) {
      return `El plazo va de 1 a ${PLAZO_MAXIMO_DIAS} días hábiles.`;
    }
  }
  return null;
}

/** HU-022 CA2: en el instante exacto todavía está en plazo. */
export function estaVencida(venceEn: Date | null, ahora: Date): boolean {
  return venceEn !== null && ahora.getTime() > venceEn.getTime();
}

export function limiteDePlazo(
  inicio: Date,
  { plazoHoras, plazoDias }: Pick<DefinicionEtapa, 'plazoHoras' | 'plazoDias'>,
  /** El instante en que se cumplen esos días hábiles. */
  trasDiasHabiles: (dias: number) => Date,
): Date | null {
  if (plazoDias) return trasDiasHabiles(plazoDias);
  return plazoHoras ? new Date(inicio.getTime() + plazoHoras * 3_600_000) : null;
}

/** HU-018 CA3: el año es el de la zona horaria de la empresa. */
export function anioEn(zonaHoraria: string, instante: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone: zonaHoraria, year: 'numeric' }).format(instante),
  );
}

export function codigo(prefijo: string, anio: number, correlativo: number): string {
  return `${prefijo}-${anio}-${String(correlativo).padStart(6, '0')}`;
}

/** Condiciones de una ruta; sin área vale cualquiera y sin límite el rango queda abierto. */
export interface Condiciones {
  areaIds: string[];
  /** En moneda base: inferior incluido y superior excluido (HU-060 CA2). */
  importeDesde: string | null;
  importeHasta: string | null;
}

export interface Ruta extends Condiciones {
  nombre: string;
  etapas: DefinicionEtapa[];
}

export interface Flujo {
  /** La ruta por defecto, obligatoria (HU-060 CA3). */
  etapas: DefinicionEtapa[];
  rutas: Ruta[];
}

const IMPORTE = /^\d{1,15}(\.\d{1,2})?$/;

const desdeDe = (c: Condiciones) => (c.importeDesde === null ? null : centimos(c.importeDesde));
const hastaDe = (c: Condiciones) => (c.importeHasta === null ? null : centimos(c.importeHasta));

/** Dos rutas se solapan si una misma solicitud podría cumplir las condiciones de ambas. */
function seSolapan(a: Condiciones, b: Condiciones): boolean {
  const areas =
    a.areaIds.length === 0 ||
    b.areaIds.length === 0 ||
    a.areaIds.some((id) => b.areaIds.includes(id));
  const antes = (hasta: bigint | null, desde: bigint | null) =>
    hasta !== null && desde !== null && hasta <= desde;
  return areas && !antes(hastaDe(a), desdeDe(b)) && !antes(hastaDe(b), desdeDe(a));
}

export function rutasInvalidas(rutas: Ruta[]): string | null {
  if (rutas.length > MAXIMO_RUTAS) return `Defina como máximo ${MAXIMO_RUTAS} rutas.`;
  for (const [indice, ruta] of rutas.entries()) {
    const quien = `Ruta "${ruta.nombre}":`;
    const limites = [ruta.importeDesde, ruta.importeHasta];
    if (limites.some((l) => l !== null && !IMPORTE.test(l))) {
      return `${quien} indique los importes con hasta 2 decimales.`;
    }
    if (ruta.areaIds.length === 0 && limites.every((l) => l === null)) {
      return `${quien} indique al menos un área o un límite de importe.`;
    }
    const [desde, hasta] = [desdeDe(ruta), hastaDe(ruta)];
    if (desde !== null && hasta !== null && hasta <= desde) {
      return `${quien} el límite superior debe ser mayor que el inferior.`;
    }
    const otra = rutas.slice(0, indice).find((r) => seSolapan(r, ruta));
    if (otra) return `Las rutas "${otra.nombre}" y "${ruta.nombre}" se solapan.`;
  }
  return null;
}

/** El índice de la única ruta que se cumple, o null para la ruta por defecto. */
export function elegirRuta(
  rutas: Condiciones[],
  datos: { areaId: string | null; importe: string | null },
): number | null {
  const importe = datos.importe === null ? null : centimos(datos.importe);
  const indice = rutas.findIndex((ruta) => {
    if (ruta.areaIds.length > 0 && !ruta.areaIds.includes(datos.areaId ?? '')) return false;
    const [desde, hasta] = [desdeDe(ruta), hastaDe(ruta)];
    if (desde === null && hasta === null) return true;
    if (importe === null) return false;
    return (desde === null || importe >= desde) && (hasta === null || importe < hasta);
  });
  return indice < 0 ? null : indice;
}

export const etapasDeRuta = (flujo: Flujo, ruta: number | null): DefinicionEtapa[] =>
  ruta === null ? flujo.etapas : flujo.rutas[ruta].etapas;
