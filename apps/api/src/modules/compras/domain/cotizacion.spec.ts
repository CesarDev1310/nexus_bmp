import { comparar, exigeJustificacion, vencida } from './cotizacion';
import type { LineaOrden } from './orden';
import { recibir } from './recepcion';

const HOY = '2026-12-03';

const cotizacion = (id: string, precioBase: string, plazoDias: number, vigenteHasta = HOY) => ({
  id,
  estado: 'Recibida' as const,
  precioBase,
  plazoDias,
  vigenteHasta,
});

describe('comparación de cotizaciones', () => {
  it('vale hasta el último día de su vigencia', () => {
    expect(vencida({ vigenteHasta: HOY }, HOY)).toBe(false);
    expect(vencida({ vigenteHasta: '2026-12-02' }, HOY)).toBe(true);
  });

  it('desde 2 resalta menor precio y plazo con sus empates, sin las vencidas', () => {
    const una = [cotizacion('a', '10.00', 5)];
    expect(comparar(una, HOY)).toMatchObject({ comparable: false, menorPrecio: new Set() });

    const todas = [
      ...una,
      cotizacion('b', '10.00', 7),
      cotizacion('c', '12.00', 3),
      cotizacion('d', '1.00', 1, '2026-12-01'),
    ];
    const { comparable, menorPrecio, menorPlazo } = comparar(todas, HOY);
    expect(comparable).toBe(true);
    expect([...menorPrecio]).toEqual(['a', 'b']);
    expect([...menorPlazo]).toEqual(['c']);
    expect(exigeJustificacion(todas[2], todas, HOY)).toBe(true);
    expect(exigeJustificacion(todas[1], todas, HOY)).toBe(false);
  });
});

const linea = (numero: number, cantidad: string, extra: Partial<LineaOrden> = {}): LineaOrden => ({
  lineaSolicitud: `l${numero}`,
  numero,
  clase: 'bien',
  descripcion: `Bien ${numero}`,
  unidad: 'unidad',
  cantidad,
  precio: '1.00',
  tasa: '0.00',
  recibida: '0.00',
  ...extra,
});

describe('recepciones', () => {
  const orden = [linea(1, '10.00'), linea(2, '1.00', { clase: 'servicio' })];

  it('no supera lo pendiente y calcula el estado de la orden', () => {
    expect(recibir(orden, [{ numero: 1, cantidad: '10.01' }])).toContain('10.00 por recibir');
    expect(recibir(orden, [{ numero: 1, cantidad: '4' }])).toMatchObject({
      estado: 'Recibida parcial',
      acumulado: new Map([[1, '4.00']]),
    });
    const todo = recibir(orden, [
      { numero: 1, cantidad: '10' },
      { numero: 2, cantidad: '1' },
    ]);
    expect(todo).toMatchObject({ estado: 'Recibida completa' });
  });

  it('rechaza líneas repetidas, ajenas o que no pueden entrar al almacén', () => {
    expect(recibir(orden, [])).toContain('al menos');
    expect(recibir(orden, [{ numero: 3, cantidad: '1' }])).toContain('no existe');
    expect(
      recibir(orden, [
        { numero: 1, cantidad: '1' },
        { numero: 1, cantidad: '1' },
      ]),
    ).toContain('repetida');
    expect(
      recibir(orden, [{ numero: 2, cantidad: '1', productoId: 'p', almacenId: 'a' }]),
    ).toContain('servicio');
    expect(recibir(orden, [{ numero: 1, cantidad: '1', productoId: 'p' }])).toContain('almacén');
  });
});
