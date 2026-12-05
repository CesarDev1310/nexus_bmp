/** HU-048: la clave de una credencial, sus alcances y su vigencia. */
import { createHash, randomBytes } from 'node:crypto';
import { esUuid } from '../../../shared/clave-tenant';

/** Cada alcance es un permiso `módulo.operación`. */
export const ALCANCES = [
  'solicitudes.consultar',
  'tareas.consultar',
  'tareas.crear',
  'inventario.consultar',
] as const;
export type AlcanceApi = (typeof ALCANCES)[number];

export const LIMITE_POR_DEFECTO = 60;
export const LIMITE_MAXIMO = 600;
export const VIGENCIA_MAXIMA_DIAS = 365;
/** HU-069 CA2. */
export const DIAS_DE_REGISTRO = 90;

const PREFIJO = 'nxk';
const FORMATO = /^nxk_([0-9a-f]{32})_([A-Za-z0-9_-]{43})$/;

export const huella = (clave: string): string => createHash('sha256').update(clave).digest('hex');

/**
 * La clave lleva la empresa para poder buscarla dentro de su propio aislamiento, sin ninguna
 * consulta que cruce empresas.
 */
export function nuevaClave(empresaId: string): {
  clave: string;
  huella: string;
  terminacion: string;
} {
  const secreto = randomBytes(32).toString('base64url');
  const clave = `${PREFIJO}_${empresaId.replaceAll('-', '')}_${secreto}`;
  return { clave, huella: huella(clave), terminacion: clave.slice(-4) };
}

/** La empresa a la que dice pertenecer la clave, o null si no tiene el formato. */
export function empresaDeClave(clave: string): string | null {
  const hex = FORMATO.exec(clave)?.[1];
  if (!hex) return null;
  const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return esUuid(id) ? id : null;
}

export type EstadoCredencial = 'Activa' | 'Vencida' | 'Revocada';

/** Vale hasta terminar el día de vencimiento, en la zona de la empresa. */
export function estadoDe(
  credencial: { venceEl: string; revocadaEn: Date | null },
  hoy: string,
): EstadoCredencial {
  if (credencial.revocadaEn) return 'Revocada';
  return credencial.venceEl < hoy ? 'Vencida' : 'Activa';
}
