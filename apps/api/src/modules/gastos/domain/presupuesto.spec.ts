import { cruzados, ejecucion, PERIODO, periodosDe } from './presupuesto';

describe('presupuesto', () => {
  it('admite años y meses, y ubica un día en ambos', () => {
    expect(['2026', '2026-12', '2026-13', '26-01'].map((p) => PERIODO.test(p))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(periodosDe('2026-12-03')).toEqual(['2026', '2026-12']);
  });

  it('calcula saldo y desviación; con monto 0 no hay porcentaje', () => {
    expect(ejecucion('200.00', '170.00')).toEqual({
      ejecutado: '170.00',
      saldo: '30.00',
      porcentaje: '85.0',
      sobregiro: false,
    });
    expect(ejecucion('100.00', '120.50')).toMatchObject({ saldo: '-20.50', sobregiro: true });
    expect(ejecucion('0', '10.00')).toMatchObject({ porcentaje: null, sobregiro: true });
    expect(ejecucion('0', '0')).toMatchObject({ porcentaje: null, sobregiro: false });
  });

  it('dice qué umbrales se alcanzaron', () => {
    expect(cruzados('100.00', '79.99', [100, 80])).toEqual([]);
    expect(cruzados('100.00', '80.00', [100, 80])).toEqual([80]);
    expect(cruzados('100.00', '130.00', [100, 80])).toEqual([80, 100]);
    expect(cruzados('0', '1.00', [80, 100])).toEqual([80, 100]);
    expect(cruzados('0', '0', [80])).toEqual([]);
  });
});
