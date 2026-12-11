/** HU-071: reglas de cobro, sin dependencias. */
import { createHmac, timingSafeEqual } from 'node:crypto';

/** CA3: la suspensión por falta de pago exige 15 días desde el primer cobro fallido. */
export const DIAS_DE_GRACIA = 15;
/** Días desde el primer fallo en que se vuelve a intentar el cobro automático. */
export const DIAS_DE_REINTENTO: readonly number[] = [3, 7, 11];
/** El cobro automático se intenta desde unos días antes del fin de la vigencia. */
export const DIAS_ANTES_DEL_COBRO = 3;
/** Un evento firmado con más antigüedad que esto se rechaza (repetición). */
export const TOLERANCIA_FIRMA_MS = 5 * 60 * 1000;
export const VIGENCIA_SESION_HORAS = 24;

const DIA_MS = 24 * 60 * 60 * 1000;

/** El siguiente reintento tras `intentos` fallos desde `primerFallo`; nulo si ya no quedan. */
export function proximoReintento(primerFallo: Date, intentos: number): Date | null {
  const dias = DIAS_DE_REINTENTO[intentos - 1];
  return dias === undefined ? null : new Date(primerFallo.getTime() + dias * DIA_MS);
}

/** CA3: la gracia termina cuando pasaron 15 días desde el primer fallo. */
export function graciaTerminada(primerFallo: Date, ahora: Date): boolean {
  return ahora.getTime() - primerFallo.getTime() >= DIAS_DE_GRACIA * DIA_MS;
}

export function finDeGracia(primerFallo: Date): Date {
  return new Date(primerFallo.getTime() + DIAS_DE_GRACIA * DIA_MS);
}

/** Firma `t.cuerpo` con HMAC-SHA256: el mismo esquema que usan los proveedores de pago. */
export function firmar(secreto: string, marca: number, cuerpo: Buffer | string): string {
  return createHmac('sha256', secreto).update(`${marca}.`).update(cuerpo).digest('hex');
}

/** CA2: cabecera `t=<ms>,v1=<hex>`. Falla si la firma no coincide o la marca es vieja o futura. */
export function firmaValida(
  secreto: string,
  cabecera: string | undefined,
  cuerpo: Buffer,
  ahora: Date,
): boolean {
  if (!cabecera) return false;
  const partes = new Map(
    cabecera.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
    }),
  );
  const marca = Number(partes.get('t'));
  const recibida = partes.get('v1');
  if (!Number.isFinite(marca) || !recibida) return false;
  if (Math.abs(ahora.getTime() - marca) > TOLERANCIA_FIRMA_MS) return false;
  const esperada = Buffer.from(firmar(secreto, marca, cuerpo), 'hex');
  const real = Buffer.from(recibida, 'hex');
  return real.length === esperada.length && timingSafeEqual(real, esperada);
}

/** Formato de dinero para avisos, sin depender del idioma del servidor. */
export function dinero(monto: number, moneda: string): string {
  return `${moneda} ${monto.toFixed(2)}`;
}
