import { base32, codigoTotp, desdeBase32, pasoDe, pasoValido } from './totp';

// Vectores de la RFC 6238, apéndice B (SHA-1).
const SECRETO = Buffer.from('12345678901234567890');

describe('TOTP', () => {
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('coincide con la RFC 6238 en t=%i', (segundos, esperado) => {
    expect(codigoTotp(SECRETO, pasoDe(new Date(segundos * 1000)), 8)).toBe(esperado);
  });

  it('admite un paso de desfase y no dos', () => {
    const ahora = new Date('2026-12-03T15:00:00Z');
    const paso = pasoDe(ahora);
    expect(pasoValido(SECRETO, codigoTotp(SECRETO, paso - 1), ahora)).toBe(paso - 1);
    expect(pasoValido(SECRETO, codigoTotp(SECRETO, paso - 2), ahora)).toBeNull();
    expect(pasoValido(SECRETO, 'abc', ahora)).toBeNull();
  });

  it('codifica en base32 de ida y vuelta', () => {
    expect(desdeBase32(base32(SECRETO))).toEqual(SECRETO);
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });
});
