import { type Campo, decimal, definicionInvalida, validarEnvio } from './campos';

const campo = (id: string, extra: Partial<Campo> = {}): Campo => ({
  id,
  etiqueta: id,
  tipo: 'texto',
  obligatorio: false,
  ...extra,
});

describe('Formularios (HU-017)', () => {
  it('TC-098: admite 50 campos y no 51', () => {
    const campos = Array.from({ length: 50 }, (_, i) => campo(`c${i}`));
    expect(definicionInvalida(campos, [])).toBeNull();
    expect(definicionInvalida([...campos, campo('c50')], [])?.campo).toBe('campos');
  });

  it('TC-099: un solo importe principal', () => {
    const importe = (id: string) => campo(id, { tipo: 'importe', principal: true });
    expect(definicionInvalida([importe('a')], [])).toBeNull();
    expect(definicionInvalida([importe('a'), importe('b')], [])).not.toBeNull();
  });

  it.each([
    ['', false],
    ['0', false],
    ['-1', false],
    ['3.75', true],
  ])('TC-100: USD con tipo de cambio "%s"', (tipoCambio, aceptado) => {
    const campos = [campo('monto', { tipo: 'importe', obligatorio: true })];
    const resultado = validarEnvio(
      campos,
      { monto: { monto: '100.00', moneda: 'USD', tipoCambio } },
      'PEN',
    );
    expect('valores' in resultado).toBe(aceptado);
  });

  it.each([
    [0, false],
    [1, true],
    [10, true],
    [11, false],
  ])('TC-102: número %s entre 1 y 10', (valor, aceptado) => {
    const campos = [campo('n', { tipo: 'numero', minimo: 1, maximo: 10 })];
    expect('valores' in validarEnvio(campos, { n: valor }, 'PEN')).toBe(aceptado);
  });

  it('D-15: redondea mitad hacia arriba sin errores de coma flotante', () => {
    expect(decimal('1.005', 2)).toBe('1.01');
    expect(decimal('-25.5', 2)).toBe('-25.50');
    expect(decimal('0.004', 2)).toBe('0.00');
    expect(decimal(250, 2)).toBe('250.00');
    expect(decimal('1e5', 2)).toBeNull();
  });

  it('un campo obligatorio con solo espacios cuenta como vacío', () => {
    const campos = [campo('t', { obligatorio: true })];
    expect(validarEnvio(campos, { t: '   ' }, 'PEN')).toMatchObject({ campo: 't' });
    expect(validarEnvio(campos, { t: '  Iñaki 😊 ', otro: 1 }, 'PEN')).toEqual({
      valores: { t: 'Iñaki 😊' },
    });
  });
});
