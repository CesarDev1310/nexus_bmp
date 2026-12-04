import { debeAvisar, formatoRestante, proximaConsulta } from './vigencia';

describe('vigencia de la sesión', () => {
  it('TC-024: no avisa a 24:59 y avisa a 25:00', () => {
    expect(debeAvisar(30 * 60 - (24 * 60 + 59))).toBe(false);
    expect(debeAvisar(30 * 60 - 25 * 60)).toBe(true);
  });

  it('vuelve a consultar justo al llegar al umbral', () => {
    expect(proximaConsulta(1800)).toBe(30);
    expect(proximaConsulta(301)).toBe(1);
    expect(proximaConsulta(300)).toBe(10);
    expect(proximaConsulta(4)).toBe(4);
    expect(proximaConsulta(0)).toBe(1);
  });

  it('muestra el tiempo como minutos y segundos', () => {
    expect(formatoRestante(300)).toBe('5:00');
    expect(formatoRestante(59.2)).toBe('1:00');
    expect(formatoRestante(-1)).toBe('0:00');
  });
});
