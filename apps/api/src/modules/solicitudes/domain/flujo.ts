/** Flujos de aprobación y resolución de aprobadores (HU-019 y HU-013). */

export const TIPOS_APROBADOR = ['usuario', 'rol', 'jefe_area', 'jefe_superior'] as const;
export type TipoAprobador = (typeof TIPOS_APROBADOR)[number];

/** El modelo admite hasta 5 etapas; en R1 se configuran 1 o 2 (HU-019 CA1). */
export const MAXIMO_ETAPAS = 2;
export const PLAZO_MAXIMO_HORAS = 720;

export interface DefinicionEtapa {
  tipo: TipoAprobador;
  usuarioId?: string | null;
  rolId?: string | null;
  /** Solo para `rol`: al área del solicitante o a toda la empresa. */
  ambito?: 'area' | 'empresa' | null;
  /** Horas calendario (HU-022 CA1). */
  plazoHoras?: number | null;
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
  return null;
}

/** HU-022 CA2: en el instante exacto todavía está en plazo. */
export function estaVencida(venceEn: Date | null, ahora: Date): boolean {
  return venceEn !== null && ahora.getTime() > venceEn.getTime();
}

export function limiteDePlazo(inicio: Date, plazoHoras: number | null | undefined): Date | null {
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
