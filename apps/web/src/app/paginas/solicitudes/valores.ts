import type { CampoFormulario, Importe } from './modelos';

/** Valores tal como los edita la pantalla: cada control tiene siempre algo que enlazar. */
export type Edicion = Record<string, string | boolean | Importe>;

export function aEdicion(
  campos: CampoFormulario[],
  valores: Record<string, unknown>,
  monedaBase: string,
): Edicion {
  return Object.fromEntries(
    campos.map((campo) => {
      const valor = valores[campo.id];
      if (campo.tipo === 'casilla') return [campo.id, valor === true];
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
  for (const campo of campos) {
    const valor = edicion[campo.id];
    if (campo.tipo === 'casilla') {
      valores[campo.id] = valor === true;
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
