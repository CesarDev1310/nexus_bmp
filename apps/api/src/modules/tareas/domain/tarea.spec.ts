import { cumplimiento, transicion, vencida } from './tarea';

describe('tarea', () => {
  it('admite solo las transiciones de la sección 4.2', () => {
    expect(transicion('Pendiente', 'iniciar')).toBe('En progreso');
    expect(transicion('En progreso', 'completar')).toBe('Completada');
    expect(transicion('Pendiente', 'cancelar')).toBe('Cancelada');
    expect(transicion('Completada', 'reabrir')).toBe('En progreso');
    expect(transicion('Pendiente', 'completar')).toBeNull();
    expect(transicion('Completada', 'cancelar')).toBeNull();
    expect(transicion('Cancelada', 'reabrir')).toBeNull();
  });

  it('vence al día siguiente de la fecha límite si sigue abierta', () => {
    const tarea = { estado: 'Pendiente' as const, fechaLimite: '2026-12-04' };
    expect(vencida(tarea, '2026-12-04')).toBe(false);
    expect(vencida(tarea, '2026-12-05')).toBe(true);
    expect(vencida({ ...tarea, estado: 'Completada' }, '2026-12-05')).toBe(false);
  });

  it('califica el cumplimiento para el reporte (HU-084)', () => {
    const base = { fechaLimite: '2026-12-04', completada: null };
    const hoy = '2026-12-10';
    expect(cumplimiento({ ...base, estado: 'Cancelada' }, hoy)).toBe('No aplica');
    expect(cumplimiento({ ...base, estado: 'Pendiente' }, hoy)).toBe('Vencida');
    expect(cumplimiento({ ...base, estado: 'Pendiente' }, '2026-12-01')).toBe('En plazo');
    expect(cumplimiento({ ...base, estado: 'Completada', completada: '2026-12-04' }, hoy)).toBe(
      'A tiempo',
    );
    expect(cumplimiento({ ...base, estado: 'Completada', completada: '2026-12-05' }, hoy)).toBe(
      'Con retraso',
    );
  });
});
