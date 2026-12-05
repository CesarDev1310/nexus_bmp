import { type LineaEdicion, lineaVacia } from '../compras/modelos';
import { totalDe } from '../compras/montos';
import type { CampoFormulario, Importe } from './modelos';

/** Valores tal como los edita la pantalla: cada control tiene siempre algo que enlazar. */
export type Edicion = Record<string, string | boolean | Importe | LineaEdicion[] | string[]>;

export function aEdicion(
  campos: CampoFormulario[],
  valores: Record<string, unknown>,
  monedaBase: string,
): Edicion {
  return Object.fromEntries(
    campos.map((campo) => {
      const valor = valores[campo.id];
      if (campo.tipo === 'casilla') return [campo.id, valor === true];
      if (campo.tipo === 'gastos') {
        const items = (Array.isArray(valor) ? valor : []) as { gasto: string }[];
        return [campo.id, items.map((i) => i.gasto)];
      }
      if (campo.tipo === 'lineas') {
        const guardadas = (Array.isArray(valor) ? valor : []) as Partial<LineaEdicion>[];
        const lineas = guardadas.map((l) => ({
          ...lineaVacia(),
          ...(l.id ? { id: l.id } : {}),
          clase: l.clase ?? 'bien',
          descripcion: String(l.descripcion ?? ''),
          cantidad: String(l.cantidad ?? ''),
          unidad: String(l.unidad ?? ''),
          precio: String(l.precio ?? ''),
          tasa: String(l.tasa ?? ''),
        }));
        return [campo.id, lineas.length > 0 ? lineas : [lineaVacia()]];
      }
      if (campo.tipo === 'importe') {
        const dato = (valor ?? {}) as Partial<Importe>;
        return [
          campo.id,
          {
            monto: String(dato.monto ?? ''),
            moneda: dato.moneda || monedaBase,
            tipoCambio: String(dato.tipoCambio ?? ''),
          },
        ];
      }
      return [campo.id, valor === null || valor === undefined ? '' : String(valor)];
    }),
  );
}

/** Lo que se envía al servidor: lo vacío no viaja. */
export function aValores(campos: CampoFormulario[], edicion: Edicion): Record<string, unknown> {
  const valores: Record<string, unknown> = {};
  const lineas = escritas(campos, edicion);
  for (const campo of campos) {
    const valor = edicion[campo.id];
    if (campo.tipo === 'casilla') {
      valores[campo.id] = valor === true;
    } else if (campo.tipo === 'gastos') {
      const elegidos = valor as string[];
      if (elegidos.length > 0) valores[campo.id] = elegidos.map((gasto) => ({ gasto }));
    } else if (campo.tipo === 'importe' && esTotalDeGastos(campos, campo)) {
      // El total de una rendición lo calcula el servidor.
    } else if (campo.tipo === 'lineas') {
      if (lineas.length > 0) valores[campo.id] = lineas;
    } else if (campo.tipo === 'importe' && esTotalDeLineas(campos, campo)) {
      const { moneda, tipoCambio } = valor as Importe;
      valores[campo.id] = {
        monto: totalDe(lineas),
        moneda: moneda.trim().toUpperCase(),
        tipoCambio: tipoCambio.trim() || null,
      };
    } else if (campo.tipo === 'importe') {
      const { monto, moneda, tipoCambio } = valor as Importe;
      if (monto.trim()) {
        valores[campo.id] = {
          monto: monto.trim(),
          moneda: moneda.trim().toUpperCase(),
          tipoCambio: tipoCambio.trim() || null,
        };
      }
    } else if (String(valor ?? '') !== '') {
      valores[campo.id] = String(valor);
    }
  }
  return valores;
}

/** En una compra el importe principal lo calculan las líneas: no se escribe. */
export const esTotalDeLineas = (campos: CampoFormulario[], campo: CampoFormulario): boolean =>
  campo.tipo === 'importe' && !!campo.principal && campos.some((c) => c.tipo === 'lineas');

export const esTotalDeGastos = (campos: CampoFormulario[], campo: CampoFormulario): boolean =>
  campo.tipo === 'importe' && !!campo.principal && campos.some((c) => c.tipo === 'gastos');

/** Las líneas con algo escrito; las que siguen en blanco no viajan. */
function escritas(campos: CampoFormulario[], edicion: Edicion): LineaEdicion[] {
  const campo = campos.find((c) => c.tipo === 'lineas');
  if (!campo) return [];
  return (edicion[campo.id] as LineaEdicion[]).filter(
    (l) => l.descripcion.trim() || l.cantidad.trim() || l.precio.trim(),
  );
}

/** Texto para leer un valor guardado. */
export function mostrar(campo: CampoFormulario, valor: unknown): string {
  if (campo.tipo === 'casilla') return valor === true ? 'Sí' : 'No';
  if (valor === null || valor === undefined || valor === '') return '—';
  if (campo.tipo === 'importe') {
    const { monto, moneda, tipoCambio } = valor as Importe;
    const cambio = tipoCambio ? ` (tipo de cambio ${tipoCambio})` : '';
    return `${moneda ?? ''} ${monto}${cambio}`.trim();
  }
  return String(valor);
}
