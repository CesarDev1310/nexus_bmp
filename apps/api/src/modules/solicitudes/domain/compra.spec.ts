import { sumar, totalDeLinea } from '../../../shared/dinero';
import { conTotal, revisarLineas } from './compra';

const linea = (extra: object = {}) => ({
  clase: 'bien',
  descripcion: 'Resma de papel',
  cantidad: '3',
  unidad: 'unidad',
  precio: '10.50',
  tasa: '18',
  ...extra,
});

describe('HU-024 líneas de compra', () => {
  it('CA3: redondea mitad hacia arriba el subtotal y el impuesto (D-15)', () => {
    expect(totalDeLinea('3.00', '10.50', '18.00')).toBe('37.17');
    // 0.5 × 0.05 = 0.025 → 0.03; el 18 % de 0.03 = 0.0054 → 0.01.
    expect(totalDeLinea('0.50', '0.05', '18.00')).toBe('0.04');
    expect(sumar(['0.10', '0.20', '1000000.00'])).toBe('1000000.30');
  });

  it('CA2: exige de 1 a 200 líneas con cantidad, precio y tasa válidos', () => {
    expect(revisarLineas([])).toContain('al menos una');
    expect(revisarLineas(Array.from({ length: 201 }, () => linea()))).toContain('200');
    expect(revisarLineas([linea({ cantidad: '0' })])).toContain('cantidad');
    expect(revisarLineas([linea({ precio: '-1' })])).toContain('precio');
    expect(revisarLineas([linea({ tasa: '101' })])).toContain('tasa');
    expect(revisarLineas([linea({ clase: 'otro' })])).toContain('bien');
    const [primera, segunda] = revisarLineas([linea({ precio: '0', tasa: '' }), linea()]) as {
      id: string;
      total: string;
    }[];
    expect([primera.total, segunda.total]).toEqual(['0.00', '37.17']);
    expect(primera.id).not.toBe(segunda.id);
  });

  it('CA3: el total que escriba la persona se ignora', () => {
    const valores = conTotal({ lineas: [linea()], total: { monto: '1.00', moneda: 'USD' } });
    expect(valores.total).toEqual({ monto: '37.17', moneda: 'USD' });
  });
});
