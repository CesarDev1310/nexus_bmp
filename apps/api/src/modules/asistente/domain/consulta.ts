/** HU-044: de la pregunta a las palabras con las que se buscan registros. */
import type { Fragmento } from '../../../shared/ia';

export const MINIMO_PREGUNTA = 3;
export const MAXIMO_PREGUNTA = 500;
/** Cuántas palabras se buscan y cuántos registros llegan al modelo. */
export const MAXIMO_PALABRAS = 5;
export const MAXIMO_FRAGMENTOS = 8;
/** Tope de texto de contexto que se envía al proveedor en una consulta. */
export const MAXIMO_CONTEXTO = 7000;

const VACIAS = new Set(
  (
    'a al algo algun alguna algunas alguno algunos ante antes aqui asi aun aunque cada como con ' +
    'cual cuales cuando cuanta cuantas cuanto cuantos de del desde donde dos el ella ellas ello ' +
    'ellos en entre era eran es esa esas ese eso esos esta estan estar este esto estos fue ' +
    'fueron ha han hasta hay la las le les lo los mas me mi mis mucho muy nada ni no nos ' +
    'nuestra nuestras nuestro nuestros o os otra otro para pero poco por porque que quien ' +
    'quienes se sea ser si sin sobre son su sus tambien tanto te tengo tiene tienen todo todos ' +
    'tu tus un una unas uno unos usted ustedes va ver y ya yo dame dime muestra muestrame ' +
    'mostrar listar lista busca buscar necesito quiero puedo puede podria saber'
  ).split(' '),
);

/** Sin tildes ni mayúsculas, solo para comparar. */
export const normalizar = (texto: string): string =>
  texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Palabras con contenido de la pregunta, en el orden en que aparecen y sin repetir. Se conservan
 * los códigos (como SOL-0012) y se descartan las palabras vacías. Se devuelven en minúsculas y
 * con sus tildes, tal como se escriben en los registros.
 */
export function palabrasClave(pregunta: string): string[] {
  const vistas = new Set<string>();
  const resultado: string[] = [];
  for (const cruda of pregunta.toLowerCase().split(/[^\p{L}\p{N}-]+/u)) {
    const palabra = cruda.replace(/^-+|-+$/g, '');
    const util = palabra.length >= 3 || (palabra.length >= 2 && /\d/.test(palabra));
    if (!util || VACIAS.has(normalizar(palabra)) || vistas.has(palabra)) continue;
    vistas.add(palabra);
    resultado.push(palabra);
    if (resultado.length === MAXIMO_PALABRAS) break;
  }
  return resultado;
}

/** Cuántas palabras de la búsqueda aparecen en el registro; el título pesa el doble. */
export function puntaje(fragmento: Fragmento, palabras: string[]): number {
  const titulo = normalizar(fragmento.titulo);
  const texto = normalizar(fragmento.texto);
  return palabras.reduce((suma, palabra) => {
    const buscada = normalizar(palabra);
    return suma + (titulo.includes(buscada) ? 2 : 0) + (texto.includes(buscada) ? 1 : 0);
  }, 0);
}

/**
 * Une lo que encontró cada fuente: sin repetir, los más pertinentes primero y sin pasar del tope
 * de contexto. A igual puntaje se conserva el orden de llegada.
 */
export function elegirFragmentos(
  encontrados: Fragmento[],
  palabras: string[],
  maximoFragmentos = MAXIMO_FRAGMENTOS,
  maximoTexto = MAXIMO_CONTEXTO,
): Fragmento[] {
  const unicos = new Map<string, Fragmento>();
  for (const f of encontrados) unicos.set(`${f.tipo}:${f.id}`, f);
  const ordenados = [...unicos.values()]
    .map((fragmento, posicion) => ({ fragmento, posicion, puntos: puntaje(fragmento, palabras) }))
    .filter((e) => e.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos || a.posicion - b.posicion);
  const elegidos: Fragmento[] = [];
  let usado = 0;
  for (const { fragmento } of ordenados) {
    const costo = fragmento.titulo.length + fragmento.texto.length;
    if (elegidos.length === maximoFragmentos || usado + costo > maximoTexto) continue;
    elegidos.push(fragmento);
    usado += costo;
  }
  return elegidos;
}
