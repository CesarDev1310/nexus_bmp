/** Días `AAAA-MM-DD` según la zona horaria de la empresa. */

const formatos = new Map<string, Intl.DateTimeFormat>();

function formato(zona: string): Intl.DateTimeFormat {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatos.set(zona, f);
  }
  return f;
}

function partes(zona: string, instante: Date): Record<string, string> {
  return Object.fromEntries(
    formato(zona)
      .formatToParts(instante)
      .map((p) => [p.type, p.value]),
  );
}

export function diaEn(zona: string, instante: Date): string {
  const p = partes(zona, instante);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Diferencia entre la hora local y UTC en ese instante. */
function desfase(zona: string, instante: number): number {
  const p = partes(zona, new Date(instante));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return local - Math.floor(instante / 1000) * 1000;
}

/** El instante en que empieza ese día en la zona. */
export function inicioDelDia(dia: string, zona: string): Date {
  const comoUtc = Date.parse(`${dia}T00:00:00Z`);
  const primero = comoUtc - desfase(zona, comoUtc);
  // El desfase pudo cambiar entre ambos instantes (horario de verano).
  return new Date(comoUtc - desfase(zona, primero));
}

export function sumarDias(dia: string, dias: number): string {
  const fecha = new Date(`${dia}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

export const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** 1 = lunes … 7 = domingo. */
export const diaDeSemana = (dia: string): number => new Date(`${dia}T00:00:00Z`).getUTCDay() || 7;
