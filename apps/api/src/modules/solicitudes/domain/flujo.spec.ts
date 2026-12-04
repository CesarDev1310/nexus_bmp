import { anioEn, codigo, estaVencida, limiteDePlazo, resolver, type Candidatos } from './flujo';

const caso = (extra: Partial<Candidatos>, excluidos: string[] = []): Candidatos => ({
  tipo: 'jefe_area',
  directos: [],
  jefes: ['jefe', 'superior'],
  respaldo: 'respaldo',
  valido: (id) => !excluidos.includes(id),
  ...extra,
});

describe('TC-108 y TC-109: tabla de escalamiento (HU-013)', () => {
  it.each([
    ['el jefe del área', caso({}), ['jefe'], 'jefe_area'],
    ['solicitante jefe: el superior', caso({}, ['jefe']), ['superior'], 'escalado'],
    ['sin jefes: el respaldo', caso({ jefes: [null, null] }), ['respaldo'], 'respaldo'],
    ['sin respaldo: nadie', caso({ jefes: [], respaldo: null }), [], 'sin_aprobador'],
    ['el respaldo es el solicitante', caso({ jefes: [] }, ['respaldo']), [], 'sin_aprobador'],
    ['jefe superior', caso({ tipo: 'jefe_superior' }), ['superior'], 'jefe_superior'],
    [
      'usuario no válido escala al área superior',
      caso({ tipo: 'usuario', directos: ['x'] }, ['x']),
      ['superior'],
      'escalado',
    ],
    ['rol con varios', caso({ tipo: 'rol', directos: ['a', 'b', 'c'] }, ['b']), ['a', 'c'], 'rol'],
  ])('%s', (_, candidatos, aprobadores, origen) => {
    expect(resolver(candidatos)).toEqual({ aprobadores, origen });
  });
});

describe('Plazos y códigos', () => {
  it('TC-151: en el instante exacto todavía está en plazo', () => {
    const inicio = new Date('2026-12-03T10:00:00Z');
    const limite = limiteDePlazo(inicio, 1);
    expect(estaVencida(limite, new Date('2026-12-03T11:00:00Z'))).toBe(false);
    expect(estaVencida(limite, new Date('2026-12-03T11:00:01Z'))).toBe(true);
    expect(estaVencida(limiteDePlazo(inicio, null), new Date('2027-06-01T00:00:00Z'))).toBe(false);
  });

  it('TC-128: el año sigue la zona horaria de la empresa', () => {
    expect(anioEn('America/Lima', new Date('2027-01-01T04:59:59Z'))).toBe(2026);
    expect(anioEn('America/Lima', new Date('2027-01-01T05:00:00Z'))).toBe(2027);
    expect(codigo('SOL', 2027, 1)).toBe('SOL-2027-000001');
  });
});
