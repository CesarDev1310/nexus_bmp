import type { NestExpressApplication } from '@nestjs/platform-express';
import { CorreoService, ProveedorCorreo } from '../../src/modules/correo';
import { codigoTotp, pasoDe } from '../../src/modules/identidad/domain/totp';
import type { Cliente, RelojFalso } from './app';
import type { CorreoFalso } from './falsos';

export function totp(secreto: Buffer, reloj: RelojFalso): string {
  return codigoTotp(secreto, pasoDe(reloj.ahora()));
}

/** Ingresa completando el segundo factor. Avanza 30 s para no repetir un código ya usado. */
export async function ingresarConMfa(
  cliente: Cliente,
  correo: string,
  secreto: Buffer,
  reloj: RelojFalso,
  password?: string,
) {
  const primero = await cliente.login(correo, password);
  if (!primero.body.mfaRequerido) throw new Error(`Se esperaba el segundo factor: ${correo}`);
  reloj.avanzar(30);
  const segundo = await cliente.post('/auth/mfa', {
    desafio: primero.body.desafio,
    codigo: totp(secreto, reloj),
  });
  if (segundo.status !== 200) throw new Error(`Segundo factor rechazado: ${segundo.status}`);
  return segundo;
}

/** Despacha la bandeja de salida y devuelve los correos recibidos por el destinatario. */
export async function correosDe(app: NestExpressApplication, destinatario: string) {
  const correo = app.get(CorreoService);
  for (let vuelta = 0; vuelta < 5; vuelta += 1) await correo.procesarPendientes();
  return app.get<CorreoFalso>(ProveedorCorreo).para(destinatario);
}

/** Token del enlace más reciente enviado a la dirección. */
export async function tokenDe(
  app: NestExpressApplication,
  destinatario: string,
  ruta: 'activar' | 'restablecer',
): Promise<string> {
  const mensajes = await correosDe(app, destinatario);
  for (const mensaje of [...mensajes].reverse()) {
    const encontrado = new RegExp(`/${ruta}#token=([\\w-]+)`).exec(mensaje.texto);
    if (encontrado) return encontrado[1];
  }
  throw new Error(`No llegó un enlace /${ruta} a ${destinatario}`);
}
