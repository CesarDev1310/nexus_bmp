export type EstadoEmpresa = 'Activa' | 'Suspendida' | 'Desactivada';

export interface ResumenEmpresa {
  id: string;
  nombreComercial: string;
  estado: EstadoEmpresa;
}

/** Columnas de la matriz de permisos (sección 3). */
export const MODULOS = [
  'configuracion',
  'solicitudes',
  'compras',
  'inventario',
  'gastos',
  'documentos',
  'tareas',
  'reportes',
  'auditoria',
] as const;
export type Modulo = (typeof MODULOS)[number];

/** Los que construye el MVP; los demás llegan con sus fases. */
export const MODULOS_MVP: readonly Modulo[] = [
  'configuracion',
  'solicitudes',
  'documentos',
  'reportes',
  'auditoria',
];

export const FORMATOS_FECHA = ['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'] as const;
/** D-18: único disponible al lanzamiento. */
export const IDIOMAS = ['es-PE'] as const;

export interface DatosEmpresa {
  razonSocial: string;
  nombreComercial: string;
  identificadorTributario: string;
  pais: string;
  direccion: string;
  moneda: string;
  zonaHoraria: string;
  correoContacto: string;
  telefonoContacto: string;
}

export interface Parametros {
  formatoFecha: string;
  zonaHoraria: string;
  idioma: string;
  prefijoSolicitud: string;
  /** HU-025: numeración de las órdenes de compra. */
  prefijoOrden: string;
  /** Cuánto pueden superar las órdenes a lo aprobado, en porcentaje. */
  toleranciaOrdenes: string;
  aprobadorRespaldoId: string | null;
}

export interface Empresa extends DatosEmpresa {
  id: string;
  estado: EstadoEmpresa;
  pausadaDesde: Date | null;
  modulos: Modulo[];
  formatoFecha: string;
  idioma: string;
  prefijoSolicitud: string;
  prefijoOrden: string;
  toleranciaOrdenes: string;
  aprobadorRespaldoId: string | null;
  logoClave: string | null;
  logoTipo: string | null;
  fechaCreacion: Date;
  version: number;
  /** HU-080 CA4: bloquea las entregas de datos durante 72 h. */
  contactoCambiadoEn: Date | null;
  desactivadaEn: Date | null;
  /** HU-080 CA3: sus datos operativos ya se borraron. */
  depuradaEn: Date | null;
}

/** Sección 4.2. */
const TRANSICIONES: Record<EstadoEmpresa, readonly EstadoEmpresa[]> = {
  Activa: ['Suspendida', 'Desactivada'],
  Suspendida: ['Activa', 'Desactivada'],
  Desactivada: ['Activa'],
};

export function transicionPermitida(desde: EstadoEmpresa, hacia: EstadoEmpresa): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

// ISO 3166-1 alfa-2.
const PAISES = new Set(
  (
    'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ ' +
    'BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM ' +
    'DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS ' +
    'GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN ' +
    'KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ ' +
    'MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM ' +
    'PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV ' +
    'SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI ' +
    'VN VU WF WS YE YT ZA ZM ZW'
  ).split(' '),
);
const MONEDAS = new Set(Intl.supportedValuesOf('currency'));
const ZONAS = new Set(Intl.supportedValuesOf('timeZone'));

export interface Invalido {
  campo: string;
  mensaje: string;
}

export const esZonaHoraria = (zona: string): boolean => ZONAS.has(zona);

/** HU-003 CA2, CA3 y CA6. Devuelve el primer dato inválido o null. */
export function datoInvalido(datos: DatosEmpresa): Invalido | null {
  if (!PAISES.has(datos.pais)) {
    return { campo: 'pais', mensaje: 'Use un código de país ISO 3166 de dos letras.' };
  }
  if (datos.pais === 'PE' && !/^\d{11}$/.test(datos.identificadorTributario)) {
    return { campo: 'identificadorTributario', mensaje: 'El RUC tiene 11 dígitos.' };
  }
  if (!MONEDAS.has(datos.moneda)) {
    return { campo: 'moneda', mensaje: 'Use un código de moneda ISO 4217.' };
  }
  if (!ZONAS.has(datos.zonaHoraria)) {
    return { campo: 'zonaHoraria', mensaje: 'Use una zona horaria IANA, como America/Lima.' };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(datos.telefonoContacto)) {
    return {
      campo: 'telefonoContacto',
      mensaje: 'Use el formato internacional, como +51987654321.',
    };
  }
  return null;
}

/** HU-006 CA5. */
export const prefijoValido = (prefijo: string): boolean => /^[A-Z0-9]{2,10}$/.test(prefijo);
