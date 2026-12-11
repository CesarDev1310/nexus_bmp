import type { Fragmento } from '../../../shared/ia';
import { elegirFragmentos, MAXIMO_PALABRAS, normalizar, palabrasClave, puntaje } from './consulta';

const f = (id: string, titulo: string, texto = ''): Fragmento => ({
  tipo: 'solicitud',
  id,
  titulo,
  texto,
  enlace: `/solicitudes/${id}`,
});

describe('palabrasClave', () => {
  it('descarta palabras vacías y conserva códigos', () => {
    expect(palabrasClave('¿Cuál es el estado de la solicitud SOL-0012?')).toEqual([
      'estado',
      'solicitud',
      'sol-0012',
    ]);
  });

  it('no repite y se limita a cinco', () => {
    const palabras = palabrasClave('alfa alfa beta gamma delta epsilon zeta eta');
    expect(palabras).toHaveLength(MAXIMO_PALABRAS);
    expect(new Set(palabras).size).toBe(palabras.length);
  });

  it('una pregunta sin contenido no busca nada', () => {
    expect(palabrasClave('¿Qué es lo que me da?')).toEqual([]);
  });
});

describe('elegirFragmentos', () => {
  it('ordena por pertinencia, sin repetir, y descarta lo que no coincide', () => {
    const elegidos = elegirFragmentos(
      [
        f('1', 'Otra cosa'),
        f('2', 'Compra de laptops'),
        f('2', 'Compra de laptops'),
        f('3', 'x', 'laptops'),
      ],
      ['laptops'],
    );
    expect(elegidos.map((e) => e.id)).toEqual(['2', '3']);
  });

  it('respeta el máximo de registros y de texto', () => {
    const muchos = Array.from({ length: 20 }, (_, i) => f(String(i), 'laptops', 'x'.repeat(100)));
    expect(elegirFragmentos(muchos, ['laptops'])).toHaveLength(8);
    expect(elegirFragmentos(muchos, ['laptops'], 8, 450).length).toBeLessThanOrEqual(4);
  });

  it('compara sin tildes ni mayúsculas', () => {
    expect(normalizar('Árbol')).toBe('arbol');
    expect(puntaje(f('1', 'Compra de ÁRBOLES'), ['arboles'])).toBe(2);
  });
});
