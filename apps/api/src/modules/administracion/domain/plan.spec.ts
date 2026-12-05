import { excesos, nivel } from './plan';

describe('límites del plan', () => {
  it('marca el 80 % y el 100 %, y nada sin límite', () => {
    expect([nivel(7, 10), nivel(8, 10), nivel(10, 10), nivel(12, 10)]).toEqual([0, 80, 100, 100]);
    expect(nivel(50, null)).toBe(0);
  });

  it('describe lo que excede un plan menor sin contar lo que cabe justo', () => {
    const plan = { maxUsuarios: 2, maxBytes: 1024 * 1024, modulos: ['configuracion'] };
    expect(excesos({ usuarios: 2, bytes: 1024 * 1024, modulos: ['configuracion'] }, plan)).toEqual(
      [],
    );
    expect(
      excesos({ usuarios: 3, bytes: 2 * 1024 * 1024, modulos: ['configuracion', 'gastos'] }, plan),
    ).toHaveLength(3);
  });
});
