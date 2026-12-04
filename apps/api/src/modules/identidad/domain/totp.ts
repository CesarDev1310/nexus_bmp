// TOTP (RFC 6238) sobre HOTP (RFC 4226): SHA-1, 6 dígitos, pasos de 30 s.
import { createHmac, randomBytes } from 'node:crypto';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PASO_SEG = 30;
const DIGITOS = 6;
/** Pasos aceptados antes y después, por el desfase de reloj del teléfono. */
const TOLERANCIA = 1;

export function nuevoSecreto(): Buffer {
  return randomBytes(20);
}

export function base32(datos: Buffer): string {
  let bits = '';
  for (const byte of datos) bits += byte.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((grupo) => ALFABETO[parseInt(grupo.padEnd(5, '0'), 2)])
    .join('');
}

export function desdeBase32(texto: string): Buffer {
  const bits = [...texto.toUpperCase().replace(/=+$/, '')]
    .map((letra) => ALFABETO.indexOf(letra).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function pasoDe(instante: Date): number {
  return Math.floor(instante.getTime() / 1000 / PASO_SEG);
}

export function codigoTotp(secreto: Buffer, paso: number, digitos = DIGITOS): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const huella = createHmac('sha1', secreto).update(contador).digest();
  const desde = huella[huella.length - 1] & 0x0f;
  const valor = huella.readUInt32BE(desde) & 0x7fffffff;
  return String(valor % 10 ** digitos).padStart(digitos, '0');
}

/** Paso al que corresponde el código, o null. Quien llama impide el reuso (HU-053 CA3). */
export function pasoValido(secreto: Buffer, codigo: string, instante: Date): number | null {
  if (!/^\d{6}$/.test(codigo)) return null;
  const actual = pasoDe(instante);
  for (let desvio = -TOLERANCIA; desvio <= TOLERANCIA; desvio += 1) {
    if (codigoTotp(secreto, actual + desvio) === codigo) return actual + desvio;
  }
  return null;
}

export function uriOtpauth(secreto: Buffer, cuenta: string): string {
  const etiqueta = encodeURIComponent(`NEXUS:${cuenta}`);
  return `otpauth://totp/${etiqueta}?secret=${base32(secreto)}&issuer=NEXUS`;
}
