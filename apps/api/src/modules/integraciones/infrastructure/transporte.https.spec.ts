import * as dns from 'node:dns/promises';
import { TransporteHttps } from './transporte.https';

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));

const resuelve = dns.lookup as unknown as jest.Mock;
const enviar = (url: string) => new TransporteHttps().enviar(url, {}, '{}');

describe('transporte de webhooks (HU-081 CA2)', () => {
  it('no conecta si algún nombre apunta a una red interna', async () => {
    resuelve.mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    await expect(enviar('https://hooks.ejemplo.com/x')).rejects.toMatchObject({
      codigo: 'DESTINO_NO_PERMITIDO',
    });
  });

  it('informa un nombre que no existe', async () => {
    resuelve.mockRejectedValueOnce(new Error('ENOTFOUND'));
    await expect(enviar('https://no-existe.ejemplo.com')).rejects.toMatchObject({
      codigo: 'DESTINO_NO_RESUELVE',
    });
  });

  it('rechaza sin consultar nombres lo que ya es interno', async () => {
    resuelve.mockClear();
    await expect(enviar('https://169.254.169.254/latest')).rejects.toMatchObject({
      codigo: 'DESTINO_NO_PERMITIDO',
    });
    expect(resuelve).not.toHaveBeenCalled();
  });
});
