import type { CookieOptions, Request, Response } from 'express';
import type { Tokens } from '../application/autenticacion.service';
import { POLITICA } from '../domain/politica';

export const COOKIE_ACCESO = 'nx_acceso';
export const COOKIE_REFRESCO = 'nx_refresco';

/** HttpOnly, Secure y SameSite (HU-001 CA6). */
const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' };
const OPCIONES_ACCESO: CookieOptions = { ...BASE, path: '/api' };
const OPCIONES_REFRESCO: CookieOptions = { ...BASE, path: '/api/v1/auth' };

export function leerCookie(peticion: Request, nombre: string): string | undefined {
  const valor = (peticion.cookies as Record<string, unknown> | undefined)?.[nombre];
  return typeof valor === 'string' && valor ? valor : undefined;
}

export function escribirCookies(respuesta: Response, tokens: Tokens): void {
  respuesta.cookie(COOKIE_ACCESO, tokens.acceso, {
    ...OPCIONES_ACCESO,
    maxAge: POLITICA.accesoSeg * 1000,
  });
  respuesta.cookie(COOKIE_REFRESCO, tokens.refresco, {
    ...OPCIONES_REFRESCO,
    maxAge: POLITICA.duracionMaximaSeg * 1000,
  });
}

export function borrarCookies(respuesta: Response): void {
  respuesta.clearCookie(COOKIE_ACCESO, OPCIONES_ACCESO);
  respuesta.clearCookie(COOKIE_REFRESCO, OPCIONES_REFRESCO);
}
