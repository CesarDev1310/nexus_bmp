import { diferencias, enmascarar } from './cambios';

interface Ficha {
  nombre: string;
  cuenta: string | null;
  etiquetas: string[];
  activo: boolean;
}

describe('HU-067: valores anteriores y nuevos', () => {
  const antes: Ficha = { nombre: 'Uno', cuenta: '0011223344', etiquetas: ['a'], activo: true };

  it('CA2: guarda solo los campos cambiados', () => {
    const despues: Ficha = { ...antes, nombre: 'Dos', etiquetas: [] };

    expect(diferencias<Ficha>(antes, despues, ['nombre', 'cuenta', 'etiquetas', 'activo'])).toEqual(
      [
        { campo: 'nombre', antes: 'Uno', despues: 'Dos' },
        { campo: 'etiquetas', antes: 'a', despues: null },
      ],
    );
  });

  it('CA2: enmascara secretos y datos bancarios', () => {
    const cambios = diferencias<Ficha>(
      antes,
      { ...antes, cuenta: '9988776655' },
      ['cuenta'],
      ['cuenta'],
    );

    expect(cambios).toEqual([{ campo: 'cuenta', antes: '••••3344', despues: '••••6655' }]);
    expect(enmascarar('123')).toBe('••••');
  });
});
