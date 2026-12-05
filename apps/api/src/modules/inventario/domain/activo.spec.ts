import { ACCIONES_ACTIVO, destino, ESTADOS_ACTIVO } from './activo';

describe('estados de un activo (sección 4.2)', () => {
  it('admite solo las transiciones listadas', () => {
    const admitidas = ESTADOS_ACTIVO.flatMap((estado) =>
      ACCIONES_ACTIVO.filter((accion) => destino(estado, accion, false)).map(
        (accion) => `${estado}:${accion}`,
      ),
    );
    expect(admitidas).toEqual([
      'Disponible:asignar',
      'Disponible:mantenimiento',
      'Disponible:baja',
      'Asignado:devolver',
      'Asignado:mantenimiento',
      'En mantenimiento:finalizar',
    ]);
  });

  it('al volver de mantenimiento recupera la asignación', () => {
    expect(destino('En mantenimiento', 'finalizar', true)).toBe('Asignado');
    expect(destino('En mantenimiento', 'finalizar', false)).toBe('Disponible');
  });
});
