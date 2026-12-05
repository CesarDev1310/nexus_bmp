import { conflicto, type Delegacion, efectivos, periodoInvalido, vigente } from './delegacion';

const delegacion = (titularId: string, delegadoId: string, extra: Partial<Delegacion> = {}) => ({
  id: `${titularId}-${delegadoId}`,
  titularId,
  delegadoId,
  desde: '2026-12-10',
  hasta: '2026-12-12',
  fechaCreacion: new Date(),
  anuladaEn: null,
  ...extra,
});

describe('HU-059 delegación', () => {
  it('CA1: hasta 90 días contando ambos extremos y sin inicio pasado', () => {
    const base = { titularId: 'a', delegadoId: 'b', desde: '2026-12-01' };
    expect(periodoInvalido({ ...base, hasta: '2027-02-28' }, '2026-12-01')).toBeNull();
    expect(periodoInvalido({ ...base, hasta: '2027-03-01' }, '2026-12-01')?.campo).toBe('hasta');
    expect(periodoInvalido({ ...base, hasta: '2026-12-01' }, '2026-12-02')?.campo).toBe('desde');
  });

  it('CA2: sin cadenas ni ciclos', () => {
    const existente = [delegacion('a', 'b')];
    expect(conflicto(delegacion('b', 'c'), existente)).toContain('cadenas');
    expect(conflicto(delegacion('c', 'a'), existente)).toContain('cadenas');
    expect(conflicto(delegacion('b', 'a'), existente)).toContain('cadenas');
    expect(conflicto(delegacion('a', 'c'), existente)).toContain('Ya tiene');
    expect(conflicto(delegacion('c', 'b'), existente)).toBeNull();
    const despues = { desde: '2026-12-13', hasta: '2026-12-14' };
    expect(conflicto(delegacion('b', 'a', despues), existente)).toBeNull();
  });

  it('CA4 y CA5: vigente del primer al último día', () => {
    const d = delegacion('a', 'b');
    expect(
      ['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-13'].map((x) => vigente(d, x)),
    ).toEqual([false, true, true, false]);
  });

  it('CA3: si el delegado no puede decidir, la conserva el titular', () => {
    const vigentes = [delegacion('a', 'b')];
    expect(efectivos(['a'], vigentes, () => true)).toEqual([
      { usuarioId: 'b', enNombreDe: 'a', delegacionId: 'a-b' },
    ]);
    expect(efectivos(['a'], vigentes, () => false)[0]).toMatchObject({
      usuarioId: 'a',
      enNombreDe: null,
    });
    expect(efectivos(['a', 'b'], vigentes, () => true)).toHaveLength(1);
    expect(efectivos(['b', 'a'], vigentes, () => true)[0].enNombreDe).toBeNull();
  });
});
