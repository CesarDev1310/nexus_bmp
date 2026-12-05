import { cantidad, comparar, efectos } from './existencias';

describe('cantidades y movimientos', () => {
  it('acepta solo los decimales del producto, sin redondear', () => {
    expect(['5', '5.000', '007.50'].map((v, i) => cantidad(v, [0, 0, 2][i]))).toEqual([
      '5',
      '5',
      '7.5',
    ]);
    expect([cantidad('5.5', 0), cantidad('1.2345', 3), cantidad('-1', 2)]).toEqual([
      null,
      null,
      null,
    ]);
    expect(cantidad('1e3', 2)).toBeNull();
  });

  it('compara por valor, no por texto', () => {
    expect([comparar('10', '9.999'), comparar('2.5', '2.500'), comparar('0.001', '1')]).toEqual([
      1, 0, -1,
    ]);
  });

  it('una transferencia resta en el origen, suma en el destino y ordena por almacén', () => {
    expect(efectos('transferencia', '3', 'b', 'a', null)).toEqual([
      { almacenId: 'a', otroAlmacenId: 'b', cantidad: '3' },
      { almacenId: 'b', otroAlmacenId: 'a', cantidad: '-3' },
    ]);
    expect(efectos('ajuste', '2', 'a', null, 'disminuye')[0].cantidad).toBe('-2');
    expect(efectos('ajuste', '2', 'a', null, 'aumenta')[0].cantidad).toBe('2');
    expect(efectos('salida', '2', 'a', null, null)[0].cantidad).toBe('-2');
  });
});
