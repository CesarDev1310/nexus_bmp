import { estadoDe, permitida } from './suscripcion';

describe('HU-007: estados de la suscripción', () => {
  const vigente = { situacion: null, fin: '2027-03-31' };

  it.each([
    ['2027-02-28', 'Activa'],
    ['2027-03-01', 'Por vencer'],
    ['2027-03-31', 'Por vencer'],
    ['2027-04-01', 'Vencida'],
  ])('el %s está %s', (hoy, estado) => {
    expect(estadoDe(vigente, hoy)).toBe(estado);
  });

  it('lo suspendido o cancelado no cambia con la fecha', () => {
    expect(estadoDe({ ...vigente, situacion: 'Suspendida' }, '2027-05-01')).toBe('Suspendida');
    expect(estadoDe({ ...vigente, situacion: 'Cancelada' }, '2027-01-01')).toBe('Cancelada');
  });

  it('solo admite las transiciones de la sección 4.2', () => {
    expect(permitida('renovar', 'Activa')).toBe(false);
    expect(permitida('renovar', 'Vencida')).toBe(true);
    expect(permitida('suspender', 'Vencida')).toBe(false);
    expect(permitida('cancelar', 'Cancelada')).toBe(false);
    expect(permitida('renovar', 'Cancelada')).toBe(false);
  });
});
