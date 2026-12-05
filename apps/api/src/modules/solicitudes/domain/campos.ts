/** Formularios de los tipos de solicitud (HU-017). */
import { MAXIMO_LINEAS, revisarLineas } from './compra';
import { decimal } from '../../../shared/dinero';

export { decimal };

export const TIPOS_CAMPO = [
  'texto',
  'texto_largo',
  'numero',
  'importe',
  'fecha',
  'lista',
  'casilla',
] as const;
/** Los demás solo existen en los formularios del sistema. */
export type TipoCampo =
  (typeof TIPOS_CAMPO)[number] | 'lineas' | 'gastos' | 'centro_costo' | 'categoria_gasto' | 'area';

export const MAXIMO_CAMPOS = 50;
const LARGO_TEXTO = 150;
const LARGO_TEXTO_LARGO = 2000;

export interface Campo {
  /** Estable entre versiones del tipo. */
  id: string;
  etiqueta: string;
  tipo: TipoCampo;
  ayuda?: string | null;
  obligatorio: boolean;
  /** Longitud en textos, valor en números e importes, fecha `AAAA-MM-DD` en fechas. */
  minimo?: number | string | null;
  maximo?: number | string | null;
  opciones?: string[] | null;
  /** Importe usado para enrutar. */
  principal?: boolean | null;
}

export interface AdjuntoRequerido {
  id: string;
  nombre: string;
  obligatorio: boolean;
}

export interface Importe {
  /** Decimal exacto con dos cifras. */
  monto: string;
  moneda: string;
  tipoCambio: string | null;
}

export type Valores = Record<string, unknown>;

export interface Invalido {
  campo: string;
  mensaje: string;
}

const MONEDAS = new Set(Intl.supportedValuesOf('currency'));
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(texto: unknown): texto is string {
  if (typeof texto !== 'string' || !ES_FECHA.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(texto);
}

const vacio = (valor: unknown): boolean =>
  valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');

/** HU-017 CA1 a CA3. Devuelve el primer problema de la definición o null. */
export function definicionInvalida(campos: Campo[], adjuntos: AdjuntoRequerido[]): Invalido | null {
  const error = (campo: string, mensaje: string): Invalido => ({ campo, mensaje });
  if (campos.length > MAXIMO_CAMPOS) {
    return error('campos', `Un tipo admite como máximo ${MAXIMO_CAMPOS} campos.`);
  }
  if (new Set(campos.map((c) => c.id)).size !== campos.length) {
    return error('campos', 'Hay campos con el mismo identificador.');
  }
  if (new Set(adjuntos.map((a) => a.id)).size !== adjuntos.length) {
    return error('adjuntos', 'Hay adjuntos con el mismo identificador.');
  }
  const principales = campos.filter((c) => c.principal);
  if (principales.length > 1) {
    return error('campos', 'Solo un campo puede ser el importe principal.');
  }
  if (principales.some((c) => c.tipo !== 'importe')) {
    return error('campos', 'El importe principal debe ser un campo de importe.');
  }
  for (const campo of campos) {
    if (campo.tipo === 'lista') {
      const opciones = campo.opciones ?? [];
      if (opciones.length === 0 || new Set(opciones).size !== opciones.length) {
        return error('campos', `La lista "${campo.etiqueta}" necesita opciones distintas.`);
      }
    }
    const { minimo, maximo } = campo;
    if (vacio(minimo) && vacio(maximo)) continue;
    const esFecha = campo.tipo === 'fecha';
    const valido = (limite: unknown) =>
      vacio(limite) || (esFecha ? fechaValida(limite) : typeof limite === 'number');
    if (!valido(minimo) || !valido(maximo)) {
      return error('campos', `Los límites de "${campo.etiqueta}" no son válidos.`);
    }
    if (!vacio(minimo) && !vacio(maximo) && (minimo as number) > (maximo as number)) {
      return error('campos', `En "${campo.etiqueta}" el mínimo supera al máximo.`);
    }
  }
  return null;
}

function fueraDeRango(campo: Campo, medida: number | string): boolean {
  const { minimo, maximo } = campo;
  return (
    (!vacio(minimo) && medida < (minimo as number | string)) ||
    (!vacio(maximo) && medida > (maximo as number | string))
  );
}

function revisarImporte(valor: unknown, monedaBase: string): Importe | string {
  const dato = (valor ?? {}) as Record<string, unknown>;
  const monto = decimal(dato.monto, 2);
  if (monto === null) return 'Ingrese un importe válido.';
  const moneda = vacio(dato.moneda) ? monedaBase : String(dato.moneda);
  if (!MONEDAS.has(moneda)) return 'Use un código de moneda ISO 4217.';
  if (moneda === monedaBase) return { monto, moneda, tipoCambio: null };
  const tipoCambio = decimal(dato.tipoCambio, 6);
  if (tipoCambio === null || Number(tipoCambio) <= 0) {
    return 'Indique un tipo de cambio mayor que 0.';
  }
  return { monto, moneda, tipoCambio };
}

function revisar(campo: Campo, valor: unknown, monedaBase: string): { valor: unknown } | string {
  const rango = 'El valor está fuera del rango permitido.';
  switch (campo.tipo) {
    case 'texto':
    case 'texto_largo': {
      if (typeof valor !== 'string') return 'Ingrese un texto.';
      const texto = valor.trim();
      const tope = campo.tipo === 'texto' ? LARGO_TEXTO : LARGO_TEXTO_LARGO;
      const largo = [...texto].length;
      if (largo > tope) return `Use como máximo ${tope} caracteres.`;
      return fueraDeRango(campo, largo) ? 'La longitud no está permitida.' : { valor: texto };
    }
    case 'numero': {
      const numero = typeof valor === 'string' ? Number(valor) : valor;
      if (typeof numero !== 'number' || !Number.isFinite(numero)) return 'Ingrese un número.';
      return fueraDeRango(campo, numero) ? rango : { valor: numero };
    }
    case 'importe': {
      const importe = revisarImporte(valor, monedaBase);
      if (typeof importe === 'string') return importe;
      return fueraDeRango(campo, Number(importe.monto)) ? rango : { valor: importe };
    }
    case 'fecha':
      if (!fechaValida(valor)) return 'Ingrese una fecha válida.';
      return fueraDeRango(campo, valor) ? rango : { valor };
    case 'lista':
      return campo.opciones?.includes(valor as string)
        ? { valor }
        : 'Seleccione una opción de la lista.';
    case 'casilla':
      return typeof valor === 'boolean' ? { valor } : 'Valor no válido.';
    case 'centro_costo':
      return typeof valor === 'string' ? { valor } : 'Seleccione un centro de costo.';
    case 'categoria_gasto':
      return typeof valor === 'string' ? { valor } : 'Seleccione una categoría.';
    case 'area':
      return typeof valor === 'string' ? { valor } : 'Seleccione un área.';
    case 'gastos':
      // El contenido lo arma el servidor antes de validar (HU-032).
      return Array.isArray(valor) && valor.length > 0 ? { valor } : 'Agregue al menos un gasto.';
    case 'lineas': {
      const lineas = revisarLineas(valor);
      return typeof lineas === 'string' ? lineas : { valor: lineas };
    }
  }
}

/** Validación completa del envío (HU-018 CA2). Ignora lo que no esté en el formulario. */
export function validarEnvio(
  campos: Campo[],
  valores: Valores,
  monedaBase: string,
): { valores: Valores } | Invalido {
  const limpios: Valores = {};
  for (const campo of campos) {
    const valor = valores[campo.id];
    const sinImporte =
      campo.tipo === 'importe' && vacio((valor as Record<string, unknown> | undefined)?.monto);
    // Una casilla obligatoria debe quedar marcada.
    const falta =
      vacio(valor) || sinImporte || (campo.tipo === 'casilla' && campo.obligatorio && !valor);
    if (falta) {
      if (campo.obligatorio) {
        return { campo: campo.id, mensaje: `Complete "${campo.etiqueta}".` };
      }
      continue;
    }
    const resultado = revisar(campo, valor, monedaBase);
    if (typeof resultado === 'string') return { campo: campo.id, mensaje: resultado };
    limpios[campo.id] = resultado.valor;
  }
  return { valores: limpios };
}

/**
 * Un borrador admite campos incompletos: solo se limita la forma de lo que se guarda, para que
 * el autoguardado no pierda lo escrito.
 */
export function valoresDeBorrador(valores: Valores): Valores | null {
  const entradas = Object.entries(valores);
  if (entradas.length > MAXIMO_CAMPOS) return null;
  const aceptable = (valor: unknown): boolean =>
    valor === null ||
    typeof valor === 'boolean' ||
    (typeof valor === 'number' && Number.isFinite(valor)) ||
    (typeof valor === 'string' && valor.length <= LARGO_TEXTO_LARGO) ||
    (typeof valor === 'object' &&
      !Array.isArray(valor) &&
      Object.keys(valor).length <= 3 &&
      Object.values(valor).every(
        (v) => v === null || (['string', 'number'].includes(typeof v) && String(v).length <= 40),
      ));
  // Las líneas de una compra son una lista de objetos del mismo corte.
  const linea = (dato: unknown): boolean =>
    typeof dato === 'object' &&
    dato !== null &&
    Object.keys(dato).length <= 8 &&
    Object.values(dato).every(
      (v) => v === null || (['string', 'number'].includes(typeof v) && String(v).length <= 2000),
    );
  return entradas.every(([clave, valor]) =>
    (clave === 'lineas' || clave === 'gastos') && Array.isArray(valor)
      ? valor.length <= MAXIMO_LINEAS && valor.every(linea)
      : clave.length <= 50 && aceptable(valor),
  )
    ? valores
    : null;
}

/** Datos del importe principal y si el contenido tiene algún importe (HU-003 CA5). */
export function resumenImportes(
  campos: Campo[],
  valores: Valores,
): { principal: Importe | null; conImportes: boolean } {
  let principal: Importe | null = null;
  let conImportes = false;
  for (const campo of campos) {
    if (campo.tipo !== 'importe' || !valores[campo.id]) continue;
    conImportes = true;
    if (campo.principal) principal = valores[campo.id] as Importe;
  }
  return { principal, conImportes };
}
