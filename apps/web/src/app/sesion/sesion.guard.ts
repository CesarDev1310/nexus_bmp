import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SesionService } from './sesion.service';

async function haySesion(sesion: SesionService): Promise<boolean> {
  if (sesion.sesion()) return true;
  try {
    return (await sesion.consultar()) !== null;
  } catch {
    return false;
  }
}

export const conSesion: CanActivateFn = async () => {
  const router = inject(Router);
  return (await haySesion(inject(SesionService))) || router.parseUrl('/ingresar');
};

export const sinSesion: CanActivateFn = async () => {
  const router = inject(Router);
  return (await haySesion(inject(SesionService))) ? router.parseUrl('/') : true;
};
