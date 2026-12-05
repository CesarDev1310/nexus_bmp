import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autoguardado, AUTOGUARDADO_MS } from './autoguardado';

describe('Autoguardado (HU-018 CA7)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const nuevo = (guardar = vi.fn(() => Promise.resolve())) => {
    const autoguardado = new Autoguardado(guardar);
    autoguardado.iniciar(() => undefined);
    return { autoguardado, guardar };
  };

  it('guarda a los 60 s solo si hubo cambios', async () => {
    const { autoguardado, guardar } = nuevo();
    await vi.advanceTimersByTimeAsync(AUTOGUARDADO_MS);
    expect(guardar).not.toHaveBeenCalled();

    autoguardado.marcar();
    await vi.advanceTimersByTimeAsync(AUTOGUARDADO_MS - 1);
    expect(guardar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(AUTOGUARDADO_MS);
    expect(guardar).toHaveBeenCalledTimes(1);
    autoguardado.detener();
  });

  it('lo escrito durante un guardado queda pendiente', async () => {
    let terminar = () => undefined as void;
    const { autoguardado } = nuevo(
      vi.fn(() => new Promise<void>((resolver) => (terminar = resolver))),
    );
    autoguardado.marcar();
    const primero = autoguardado.ahora();
    autoguardado.marcar();
    terminar();
    await primero;
    expect(autoguardado.pendiente()).toBe(true);
    autoguardado.detener();
  });

  it('si el guardado falla, lo reintenta', async () => {
    const guardar = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue(undefined);
    const { autoguardado } = nuevo(guardar);
    autoguardado.marcar();
    await expect(autoguardado.ahora()).rejects.toThrow('sin red');
    expect(autoguardado.pendiente()).toBe(true);
    await autoguardado.ahora();
    expect(autoguardado.pendiente()).toBe(false);
    autoguardado.detener();
  });
});
