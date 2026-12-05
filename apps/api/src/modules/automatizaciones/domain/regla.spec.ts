import { cumple, espera, leerAccion, leerCondiciones } from './regla';

describe('reglas de automatización', () => {
  const datos = { estado: 'Aprobada', importe: '1500.00', areaId: null };

  it('cumple todas las condiciones o ninguna cuenta', () => {
    const condiciones = leerCondiciones('solicitud', [
      { campo: 'estado', operador: 'igual', valor: 'Aprobada' },
      { campo: 'importe', operador: 'mayor_igual', valor: '1500' },
    ]);
    expect(cumple(condiciones, datos)).toBe(true);
    expect(cumple(condiciones, { ...datos, importe: '1499.99' })).toBe(false);
    expect(cumple(condiciones, { ...datos, importe: null })).toBe(false);
    expect(cumple([], datos)).toBe(true);
  });

  it('no admite acciones que decidan ni datos que no se comparan', () => {
    expect(() => leerAccion('solicitud', { tipo: 'aprobar' })).toThrow('Acción desconocida.');
    expect(() => leerAccion('solicitud', { tipo: 'asignar_tarea' })).toThrow();
    expect(() =>
      leerCondiciones('tarea', [{ campo: 'importe', operador: 'igual', valor: '1' }]),
    ).toThrow();
    expect(() =>
      leerCondiciones('solicitud', [{ campo: 'estado', operador: 'mayor_igual', valor: '1' }]),
    ).toThrow();
  });

  it('reintenta tres veces con esperas crecientes', () => {
    expect([1, 2, 3, 4].map(espera)).toEqual([60, 300, 1800, null]);
  });
});
