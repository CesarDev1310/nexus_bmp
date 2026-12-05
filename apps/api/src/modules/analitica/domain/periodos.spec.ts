import { amplitudEnMeses, periodos, sumarMeses, ultimoDia } from './periodos';

describe('periodos de las tendencias (HU-066 CA1)', () => {
  it('cuenta meses cruzando el año', () => {
    expect(sumarMeses('2026-01', -11)).toBe('2025-02');
    expect(amplitudEnMeses('2025-01', '2026-12')).toBe(24);
    expect(amplitudEnMeses('2026-02', '2026-01')).toBe(0);
    expect(ultimoDia('2028-02')).toBe('2028-02-29');
  });

  it('agrupa por mes y por trimestre, sin salirse del rango', () => {
    expect(periodos('2025-12', '2026-01', 'mes').map((p) => p.etiqueta)).toEqual([
      'dic 2025',
      'ene 2026',
    ]);
    expect(periodos('2026-02', '2026-04', 'trimestre')).toEqual([
      { clave: '2026-T1', etiqueta: 'T1 2026', meses: ['2026-02', '2026-03'] },
      { clave: '2026-T2', etiqueta: 'T2 2026', meses: ['2026-04'] },
    ]);
  });
});
