import { agrupar, aprobadoresDe, type EtapaMedida, indicador } from './indicadores';

const hora = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
const etapa = (extra: Partial<EtapaMedida>): EtapaMedida => ({
  tipoId: 't',
  areaId: 'a',
  estado: 'Aprobada',
  aprobadores: ['luis'],
  decididoPor: 'luis',
  inicio: hora(0),
  decididoEn: hora(2),
  venceEn: hora(4),
  pausadoMs: 0,
  ...extra,
});

describe('HU-043 indicadores', () => {
  it('CA1: promedio y mediana, descontando la suspensión', () => {
    const r = indicador(
      [
        etapa({}),
        etapa({ decididoEn: hora(4) }),
        etapa({ decididoEn: hora(20), pausadoMs: 8 * 3_600_000 }),
      ],
      hora(23),
    );
    expect(r).toMatchObject({ decididas: 3, promedioHoras: 6, medianaHoras: 4 });
  });

  it('CA2: cumplimiento sobre decididas con plazo y pendientes vencidas', () => {
    const pendiente = { estado: 'Activa' as const, decididoPor: null, decididoEn: null };
    const r = indicador(
      [
        etapa({}),
        etapa({ decididoEn: hora(5) }),
        etapa({ ...pendiente, venceEn: hora(3) }),
        etapa({ ...pendiente, venceEn: hora(30) }),
        etapa({ venceEn: null }),
      ],
      hora(10),
    );
    expect(r).toMatchObject({ medibles: 3, enPlazo: 1, cumplimiento: 1 / 3 });
    expect(indicador([], hora(1))).toMatchObject({ cumplimiento: null, promedioHoras: null });
  });

  it('agrupa por quien decidió o por los asignados', () => {
    const grupos = agrupar(
      [
        etapa({}),
        etapa({
          estado: 'Activa',
          decididoPor: null,
          decididoEn: null,
          aprobadores: ['ana', 'luis'],
        }),
      ],
      aprobadoresDe,
      hora(10),
    );
    expect(grupos.map((g) => [g.id, g.indicador.medibles])).toEqual([
      ['luis', 2],
      ['ana', 1],
    ]);
  });
});
