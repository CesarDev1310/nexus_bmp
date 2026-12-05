import { randomUUID } from 'node:crypto';
import { empresaDeClave, estadoDe, nuevaClave } from './credencial';
import { direccionPublica, motivoDeRechazo } from './destino';
import { esperaDeEntrega, firmar } from './webhook';

describe('credenciales', () => {
  it('la clave dice su empresa y no se puede deducir de lo guardado', () => {
    const empresaId = randomUUID();
    const { clave, huella, terminacion } = nuevaClave(empresaId);
    expect(empresaDeClave(clave)).toBe(empresaId);
    expect(huella).not.toContain(clave.slice(-20));
    expect(clave.endsWith(terminacion)).toBe(true);
    expect(empresaDeClave('nxk_corta')).toBeNull();
  });

  it('vence al terminar su último día', () => {
    const credencial = { venceEl: '2026-12-10', revocadaEn: null };
    expect(estadoDe(credencial, '2026-12-10')).toBe('Activa');
    expect(estadoDe(credencial, '2026-12-11')).toBe('Vencida');
    expect(estadoDe({ ...credencial, revocadaEn: new Date() }, '2026-12-01')).toBe('Revocada');
  });
});

describe('destinos de webhooks (HU-081 CA2)', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.31.255.1',
    '192.168.0.10',
    '169.254.169.254',
    '100.100.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:8.8.8.8',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
  ])('rechaza %s', (ip) => expect(direccionPublica(ip)).toBe(false));

  it('admite direcciones públicas', () => {
    expect(direccionPublica('93.184.216.34')).toBe(true);
    expect(direccionPublica('2606:4700::1111')).toBe(true);
  });

  it.each([
    'http://hooks.ejemplo.com/x',
    'ftp://hooks.ejemplo.com',
    'https://localhost/x',
    'https://servidor/x',
    'https://bd.internal/x',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://2130706433/x',
    'https://usuario:clave@hooks.ejemplo.com',
    'no es una dirección',
  ])('rechaza la dirección %s', (url) => expect(motivoDeRechazo(url)).not.toBeNull());

  it('admite una dirección https pública', () => {
    expect(motivoDeRechazo('https://hooks.ejemplo.com/n8n/abc')).toBeNull();
  });
});

describe('firma de webhooks', () => {
  it('cambia con el cuerpo, el secreto y la hora', () => {
    const hora = new Date('2026-12-03T15:00:00Z');
    const firma = firmar('s', '{}', hora);
    expect(firma).toMatch(/^t=1796310000,v1=[0-9a-f]{64}$/);
    expect(firmar('s', '{"a":1}', hora)).not.toBe(firma);
    expect(firmar('otro', '{}', hora)).not.toBe(firma);
    expect([1, 4, 5].map(esperaDeEntrega)).toEqual([60, 7200, null]);
  });
});
