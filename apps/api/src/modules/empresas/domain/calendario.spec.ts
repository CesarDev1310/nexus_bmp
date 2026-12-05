import { diaEn, inicioDelDia } from '../../../shared/fechas';
import { type Calendario, DIA_HABIL_MS, sumarHabil, tiempoHabil } from './calendario';

const LIMA: Calendario = {
  diasLaborables: [1, 2, 3, 4, 5],
  feriados: [{ fecha: '2026-12-08', nombre: 'Inmaculada Concepción' }],
  zonaHoraria: 'America/Lima',
};
/** Hora de Lima (UTC-5). */
const lima = (texto: string) => new Date(`${texto}-05:00`);

describe('HU-078 plazos en días hábiles', () => {
  it('un día hábil desde el viernes por la tarde vence el lunes a la misma hora', () => {
    expect(sumarHabil(lima('2026-12-04T15:00:00'), DIA_HABIL_MS, LIMA)).toEqual(
      lima('2026-12-07T15:00:00'),
    );
  });

  it('los feriados no consumen plazo', () => {
    expect(sumarHabil(lima('2026-12-07T10:00:00'), DIA_HABIL_MS, LIMA)).toEqual(
      lima('2026-12-09T10:00:00'),
    );
  });

  it('lo que empieza en fin de semana cuenta desde el lunes', () => {
    expect(sumarHabil(lima('2026-12-12T10:00:00'), DIA_HABIL_MS, LIMA)).toEqual(
      lima('2026-12-15T00:00:00'),
    );
  });

  it('usa el día de la zona de la empresa y no el de UTC', () => {
    // Viernes 20:00 en Lima ya es sábado en UTC.
    expect(sumarHabil(lima('2026-12-04T20:00:00'), DIA_HABIL_MS, LIMA)).toEqual(
      lima('2026-12-07T20:00:00'),
    );
  });

  it('mide el tiempo hábil entre dos instantes', () => {
    expect(tiempoHabil(lima('2026-12-04T15:00:00'), lima('2026-12-07T15:00:00'), LIMA)).toBe(
      DIA_HABIL_MS,
    );
    expect(tiempoHabil(lima('2026-12-05T00:00:00'), lima('2026-12-07T00:00:00'), LIMA)).toBe(0);
  });

  it('respeta el cambio de horario de verano', () => {
    expect(inicioDelDia('2026-03-29', 'Europe/Madrid').toISOString()).toBe(
      '2026-03-28T23:00:00.000Z',
    );
    expect(inicioDelDia('2026-03-30', 'Europe/Madrid').toISOString()).toBe(
      '2026-03-29T22:00:00.000Z',
    );
    expect(diaEn('America/Lima', new Date('2026-12-05T03:00:00Z'))).toBe('2026-12-04');
  });
});
