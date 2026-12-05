import { anotar, evaluarAlertas, type Minuto, minutoVacio, p95 } from './metricas';

function minutos(errores: number, duracionMs = 20, cuantos = 5): Minuto[] {
  return Array.from({ length: cuantos }, (_, indice) => {
    const minuto = minutoVacio(100 + indice);
    for (let n = 0; n < 200; n += 1) anotar(minuto, duracionMs, n < errores ? 500 : 200);
    return minuto;
  });
}

describe('Métricas y alertas (HU-075)', () => {
  it('TC-029 no alerta con 2.0 % de 5xx y sí con 2.5 %', () => {
    expect(evaluarAlertas(minutos(4), 105)).toEqual([]);
    expect(evaluarAlertas(minutos(5), 105)).toEqual(['errores_5xx']);
  });

  it('exige los 5 minutos seguidos', () => {
    expect(evaluarAlertas(minutos(5, 20, 4), 104)).toEqual([]);
    expect(evaluarAlertas(minutos(5), 106)).toEqual([]);
  });

  it('alerta con p95 mayor a 3 s, no con 3 s exactos', () => {
    expect(evaluarAlertas(minutos(0, 3000), 105)).toEqual([]);
    expect(evaluarAlertas(minutos(0, 3001), 105)).toEqual(['latencia_p95']);
  });

  it('calcula el p95 sobre el conjunto', () => {
    const minuto = minutoVacio(1);
    for (let n = 0; n < 94; n += 1) anotar(minuto, 8, 200);
    for (let n = 0; n < 6; n += 1) anotar(minuto, 900, 200);
    expect(p95([minuto])).toBe(1000);
  });
});
