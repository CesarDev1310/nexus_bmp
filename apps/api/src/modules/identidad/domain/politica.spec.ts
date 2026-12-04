import { motivoDeRechazo, vigenciaSesion } from './politica';

describe('motivoDeRechazo', () => {
  it('deja entrar solo a cuentas activas de empresas activas', () => {
    expect(motivoDeRechazo('Activo', true)).toBeNull();
    expect(motivoDeRechazo('Activo', false)?.codigo).toBe('EMPRESA_NO_ACTIVA');
    expect(motivoDeRechazo('Inactivo', false)?.codigo).toBe('CUENTA_INACTIVA');
    expect(motivoDeRechazo('Invitado', true)?.codigo).toBe('CUENTA_SIN_ACTIVAR');
  });
});

describe('vigenciaSesion', () => {
  const inicio = new Date('2026-12-03T15:00:00Z');
  const trasSegundos = (s: number) => new Date(inicio.getTime() + s * 1000);

  it('cuenta desde la última actividad', () => {
    expect(vigenciaSesion(inicio, trasSegundos(43200), trasSegundos(1500))).toEqual({
      expiraEnSegundos: 300,
      limitadaPorDuracionMaxima: false,
    });
  });

  it('nunca supera la duración máxima ni baja de cero', () => {
    expect(vigenciaSesion(inicio, trasSegundos(100), inicio)).toEqual({
      expiraEnSegundos: 100,
      limitadaPorDuracionMaxima: true,
    });
    expect(vigenciaSesion(inicio, trasSegundos(100), trasSegundos(200)).expiraEnSegundos).toBe(0);
  });
});
