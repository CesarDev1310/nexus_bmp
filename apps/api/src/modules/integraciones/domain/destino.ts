/** HU-081 CA2: un webhook solo puede salir hacia direcciones públicas de internet. */
import { BlockList, isIP } from 'node:net';

const v4 = new BlockList();
for (const [red, prefijo] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  v4.addSubnet(red, prefijo, 'ipv4');
}

/** En IPv6 se admite solo lo global, menos lo reservado o que encapsula IPv4. */
const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');
const v6Reservado = new BlockList();
v6Reservado.addSubnet('2001::', 23, 'ipv6');
v6Reservado.addSubnet('2001:db8::', 32, 'ipv6');
v6Reservado.addSubnet('2002::', 16, 'ipv6');
v6Reservado.addSubnet('3fff::', 20, 'ipv6');

export function direccionPublica(ip: string): boolean {
  const familia = isIP(ip);
  if (familia === 4) return !v4.check(ip, 'ipv4');
  if (familia === 6) return v6Global.check(ip, 'ipv6') && !v6Reservado.check(ip, 'ipv6');
  return false;
}

const NOMBRES_INTERNOS = /(^|\.)(localhost|local|internal|intranet|lan|home\.arpa|test|invalid)$/i;

/**
 * Lo que se puede rechazar sin consultar el DNS. Devuelve el motivo, o null si pasa. Las
 * direcciones del nombre se comprueban en cada envío.
 */
export function motivoDeRechazo(direccion: string): string | null {
  let url: URL;
  try {
    url = new URL(direccion);
  } catch {
    return 'Ingrese una dirección web válida.';
  }
  if (url.protocol !== 'https:') return 'La dirección debe usar https.';
  if (url.username || url.password) return 'No incluya usuario ni contraseña en la dirección.';
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host)) {
    return direccionPublica(host) ? null : 'No se admiten direcciones de redes internas.';
  }
  if (!host.includes('.') || NOMBRES_INTERNOS.test(host)) {
    return 'No se admiten direcciones de redes internas.';
  }
  return null;
}
