import { COMPROMETIDAS_BASE, motivoDeContrasenaInvalida } from './contrasena';

const comprometidas = new Set<string>(COMPROMETIDAS_BASE);

describe('Política de contraseñas (D-08)', () => {
  it.each([
    [11, false],
    [12, true],
    [128, true],
    [129, false],
  ])('TC-043 con %i caracteres: aceptada=%s', (largo, aceptada) => {
    const password = 'x7'.repeat(100).slice(0, largo);
    expect(motivoDeContrasenaInvalida(password, comprometidas) === null).toBe(aceptada);
  });

  it('TC-044 rechaza una comprometida, sin importar mayúsculas', () => {
    expect(motivoDeContrasenaInvalida('PassWord123456', comprometidas)).toContain('filtraciones');
  });
});
