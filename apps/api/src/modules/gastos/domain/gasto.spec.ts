import { estadoDeGasto, leerGasto } from './gasto';

const ID = '0a000000-0000-4000-8000-000000000001';

describe('gasto', () => {
  it('toma el estado de la solicitud que lo tramita (sección 4.2)', () => {
    expect(estadoDeGasto('Observada')).toBe('Observado');
    expect(estadoDeGasto('Aprobada')).toBe('Aprobado');
    expect(estadoDeGasto('Cancelada')).toBe('Anulado');
    expect(() => estadoDeGasto('Cerrada')).toThrow();
  });

  it('lee un formulario completo y convierte a la moneda base (D-15)', () => {
    const leido = leerGasto(
      {
        fecha: '2026-12-01',
        categoria: ID,
        area: ID,
        centro_costo: ID,
        proveedor: '  Taxi Sur ',
        comprobante: 'F001-7',
        importe: { monto: '100.00', moneda: 'USD', tipoCambio: '3.755' },
      },
      'PEN',
    );
    expect(leido).toMatchObject({
      proveedor: 'Taxi Sur',
      moneda: 'USD',
      tipoCambio: '3.755',
      importeBase: '375.50',
    });
  });

  it('deja vacío lo que un borrador todavía no tiene bien', () => {
    const leido = leerGasto(
      { fecha: '2026-02-30', categoria: 'x', importe: { monto: '1,5', moneda: 'USD' } },
      'PEN',
    );
    expect(leido).toMatchObject({
      fecha: null,
      categoriaId: null,
      importe: null,
      importeBase: null,
    });
    expect(leerGasto({ importe: { monto: '10', moneda: 'USD' } }, 'PEN').importeBase).toBeNull();
    expect(leerGasto({ importe: { monto: '10' } }, 'PEN').importeBase).toBe('10');
  });
});
