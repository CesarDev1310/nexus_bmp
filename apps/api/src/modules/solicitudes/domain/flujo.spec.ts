import {
  anioEn,
  type Candidatos,
  codigo,
  elegirRuta,
  estaVencida,
  limiteDePlazo,
  resolver,
  type Ruta,
  rutasInvalidas,
} from './flujo';
import { importeEnBase } from '../../../shared/dinero';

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
    const habiles = () => inicio;
    const limite = limiteDePlazo(inicio, { plazoHoras: 1 }, habiles);
    expect(estaVencida(limite, new Date('2026-12-03T11:00:00Z'))).toBe(false);
    expect(estaVencida(limite, new Date('2026-12-03T11:00:01Z'))).toBe(true);
    const sinPlazo = limiteDePlazo(inicio, {}, habiles);
    expect(estaVencida(sinPlazo, new Date('2027-06-01T00:00:00Z'))).toBe(false);
  });

  it('TC-128: el año sigue la zona horaria de la empresa', () => {
    expect(anioEn('America/Lima', new Date('2027-01-01T04:59:59Z'))).toBe(2026);
    expect(anioEn('America/Lima', new Date('2027-01-01T05:00:00Z'))).toBe(2027);
    expect(codigo('SOL', 2027, 1)).toBe('SOL-2027-000001');
  });
});

describe('HU-060 rutas condicionales', () => {
  const ruta = (extra: Partial<Ruta>): Ruta => ({
    nombre: 'r',
    areaIds: [],
    importeDesde: null,
    importeHasta: null,
    etapas: [],
    ...extra,
  });
  const bajos = ruta({ nombre: 'bajos', importeHasta: '1000' });
  const altos = ruta({ nombre: 'altos', importeDesde: '1000' });

  it('el límite inferior se incluye y el superior se excluye', () => {
    const elegir = (importe: string | null) => elegirRuta([bajos, altos], { areaId: 'a', importe });
    expect(elegir('999.99')).toBe(0);
    expect(elegir('1000.00')).toBe(1);
    expect(elegir(null)).toBeNull();
  });

  it('combina área e importe', () => {
    const ventas = ruta({ areaIds: ['ventas'], importeDesde: '500' });
    expect(elegirRuta([ventas], { areaId: 'ventas', importe: '600' })).toBe(0);
    expect(elegirRuta([ventas], { areaId: 'ventas', importe: '100' })).toBeNull();
    expect(elegirRuta([ventas], { areaId: 'otra', importe: '600' })).toBeNull();
  });

  it('rechaza rangos solapados, vacíos o sin condiciones', () => {
    expect(rutasInvalidas([bajos, altos])).toBeNull();
    expect(rutasInvalidas([bajos, ruta({ importeDesde: '999.99' })])).toContain('solapan');
    expect(rutasInvalidas([ruta({ areaIds: ['a'] }), ruta({ areaIds: ['b'] })])).toBeNull();
    expect(rutasInvalidas([ruta({ areaIds: ['a'] }), bajos])).toContain('solapan');
    expect(rutasInvalidas([ruta({})])).toContain('al menos');
    expect(rutasInvalidas([ruta({ importeDesde: '10', importeHasta: '10' })])).toContain('mayor');
  });

  it('CA4: convierte a la moneda base redondeando al céntimo', () => {
    expect(importeEnBase('100.00', 'USD', '3.755', 'PEN')).toBe('375.50');
    expect(importeEnBase('0.01', 'USD', '3.5', 'PEN')).toBe('0.04');
    expect(importeEnBase('100.00', 'PEN', null, 'PEN')).toBe('100.00');
  });
});
