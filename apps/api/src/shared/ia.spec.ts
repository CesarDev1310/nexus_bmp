import {
  atipicoPorMediana,
  criterioDeMediana,
  FACTOR_ATIPICO,
  MUESTRA_MINIMA,
  mediana,
  porPalabras,
  textoParaContexto,
} from './ia';

describe('HU-045 CA2: criterio de atípico', () => {
  it('la mediana de una lista par e impar', () => {
    expect(mediana([])).toBeNull();
    expect(mediana([5, 1, 3])).toBe(3);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
  });

  it('un importe es atípico si supera 3 veces la mediana de los demás', () => {
    const demas = [100, 100, 100, 100, 100];
    expect(atipicoPorMediana(300, demas).atipico).toBe(false);
    expect(atipicoPorMediana(300.01, demas)).toEqual({ atipico: true, mediana: 100 });
    expect(FACTOR_ATIPICO).toBe(3);
  });

  it('con pocos datos no opina', () => {
    expect(atipicoPorMediana(10_000, Array(MUESTRA_MINIMA - 1).fill(1)).atipico).toBe(false);
  });

  it('una mediana de cero no marca todo como atípico', () => {
    expect(atipicoPorMediana(10, [0, 0, 0, 0, 0]).atipico).toBe(false);
  });

  it('el criterio se explica con la categoría, la mediana y la muestra', () => {
    const texto = criterioDeMediana({
      que: 'El gasto',
      categoria: 'Viáticos',
      valor: 'PEN 900.00',
      mediana: 'PEN 100.00',
      muestra: 8,
    });
    expect(texto).toContain('3 veces la mediana');
    expect(texto).toContain('Viáticos');
    expect(texto).toContain('8 registros');
    expect(texto).toContain('12 meses');
  });
});

describe('utilidades de contexto', () => {
  it('limpia y recorta el texto de los registros', () => {
    expect(textoParaContexto('  a\u0000b \n\n c  ')).toBe('a b c');
    expect(textoParaContexto('x'.repeat(500), 100)).toHaveLength(100);
    expect(textoParaContexto(null)).toBe('');
  });

  it('busca palabra por palabra y une sin repetir', async () => {
    const orden: string[] = [];
    const encontrados = await porPalabras(['a', 'b'], (p) => {
      orden.push(p);
      return Promise.resolve([{ id: '1' }, { id: p }]);
    });
    expect(orden).toEqual(['a', 'b']);
    expect(encontrados.map((e) => e.id)).toEqual(['1', 'a', 'b']);
  });
});
