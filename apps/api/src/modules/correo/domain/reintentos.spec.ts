import { esperaTras } from './reintentos';

describe('Reintentos de correo (HU-079 CA2)', () => {
  it('permite 3 reintentos con espera creciente y luego se rinde', () => {
    expect([1, 2, 3, 4].map(esperaTras)).toEqual([60, 300, 1800, null]);
  });
});
