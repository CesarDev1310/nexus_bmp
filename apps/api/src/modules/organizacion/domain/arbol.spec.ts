import { altura, creaCiclo, nivel, subarbol } from './arbol';

const nodos = [
  { id: 'gerencia', padreId: null },
  { id: 'operaciones', padreId: 'gerencia' },
  { id: 'logistica', padreId: 'operaciones' },
  { id: 'finanzas', padreId: 'gerencia' },
];

describe('Árbol de áreas (HU-012)', () => {
  it('calcula niveles, subárboles y alturas', () => {
    expect(nivel(nodos, 'logistica')).toBe(3);
    expect(nivel(nodos, null)).toBe(0);
    expect([...subarbol(nodos, 'operaciones')].sort()).toEqual(['logistica', 'operaciones']);
    expect(altura(nodos, 'gerencia')).toBe(3);
    expect(altura(nodos, 'finanzas')).toBe(1);
  });

  it('detecta los ciclos', () => {
    expect(creaCiclo(nodos, 'gerencia', 'logistica')).toBe(true);
    expect(creaCiclo(nodos, 'gerencia', 'gerencia')).toBe(true);
    expect(creaCiclo(nodos, 'logistica', 'finanzas')).toBe(false);
    expect(creaCiclo(nodos, 'logistica', null)).toBe(false);
  });
});
