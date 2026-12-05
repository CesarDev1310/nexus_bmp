import {
  armarLineas,
  type LineaAprobada,
  type LineaOrden,
  type OrdenConLineas,
  pendientes,
  sePuedeAnular,
  superaLoAprobado,
  totalDeOrden,
} from './orden';

const aprobada: LineaAprobada = {
  id: 'a',
  clase: 'bien',
  descripcion: 'Resma de papel',
  unidad: 'unidad',
  cantidad: '10.00',
  precio: '10.00',
  tasa: '18.00',
};

const linea = (cantidad: string, recibida = '0.00'): LineaOrden => ({
  lineaSolicitud: 'a',
  numero: 1,
  clase: 'bien',
  descripcion: 'Resma de papel',
  unidad: 'unidad',
  cantidad,
  precio: '10.00',
  tasa: '18.00',
  recibida,
});

const orden = (
  estado: OrdenConLineas['estado'],
  lineas: LineaOrden[],
  totalBase = totalDeOrden(lineas),
): OrdenConLineas => ({
  id: 'o',
  codigo: 'OC-2026-000001',
  solicitudId: 's',
  proveedorId: 'p',
  estado,
  moneda: 'PEN',
  tipoCambio: null,
  total: totalDeOrden(lineas),
  totalBase,
  observaciones: '',
  motivo: null,
  emitidaEn: null,
  creadoPor: 'u',
  fechaCreacion: new Date(0),
  version: 1,
  lineas,
});

describe('HU-025 órdenes de compra', () => {
  it('CA7: suman las no anuladas; la cerrada con saldo, solo lo recibido', () => {
    const queda = pendientes(
      [aprobada],
      [
        orden('Borrador', [linea('2')]),
        orden('Anulada', [linea('5')]),
        orden('Cerrada con saldo pendiente', [linea('4', '1.00')]),
      ],
    );
    expect(queda.get('a')).toBe('7.00');
  });

  it('CA1: no supera la cantidad aprobada por línea', () => {
    const otras = [orden('Emitida', [linea('6')])];
    expect(armarLineas([{ lineaSolicitud: 'a', cantidad: '4.01' }], [aprobada], otras)).toContain(
      '4.00',
    );
    expect(armarLineas([{ lineaSolicitud: 'x', cantidad: '1' }], [aprobada], [])).toContain(
      'no corresponde',
    );
    expect(armarLineas([], [aprobada], [])).toContain('al menos una');
    const lineas = armarLineas(
      [{ lineaSolicitud: 'a', cantidad: '4' }],
      [aprobada],
      otras,
    ) as LineaOrden[];
    // Precio y tasa salen de la solicitud si no se indican otros.
    expect(totalDeOrden(lineas)).toBe('47.20');
  });

  it('CA3: la tolerancia se aplica sobre lo aprobado en moneda base', () => {
    const una = [orden('Emitida', [linea('10')], '118.00')];
    expect(superaLoAprobado(una, '118.00', '0.00')).toBe(false);
    expect(superaLoAprobado(una, '117.99', '0.00')).toBe(true);
    expect(superaLoAprobado([orden('Emitida', [linea('1')], '105.00')], '100.00', '5.00')).toBe(
      false,
    );
    expect(superaLoAprobado([orden('Emitida', [linea('1')], '105.01')], '100.00', '5.00')).toBe(
      true,
    );
    // Cerrada con la mitad recibida: ocupa la mitad.
    const cerrada = orden('Cerrada con saldo pendiente', [linea('10', '5.00')], '118.00');
    expect(superaLoAprobado([cerrada], '59.00', '0.00')).toBe(false);
  });

  it('CA4: se anulan sin recepciones', () => {
    expect(sePuedeAnular(orden('Emitida', [linea('1')]))).toBe(true);
    expect(sePuedeAnular(orden('Emitida', [linea('2', '1.00')]))).toBe(false);
    expect(sePuedeAnular(orden('Recibida completa', [linea('1')]))).toBe(false);
  });
});
