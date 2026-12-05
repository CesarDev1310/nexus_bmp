import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccesoService, type Modulo, type Operacion } from '../nucleo/acceso.service';
import { type Sesion, SesionService } from './sesion.service';

async function sesionActual(servicio: SesionService): Promise<Sesion | null> {
  const actual = servicio.sesion();
  if (actual) return actual;
  try {
    return await servicio.consultar();
  } catch {
    return null;
  }
}

/** Exige sesión y, si el segundo factor está pendiente, lleva a configurarlo. */
export const conSesion: CanActivateFn = async (_ruta, estado) => {
  const router = inject(Router);
  const servicio = inject(SesionService);
  let sesion: Sesion | null;
  try {
    sesion = servicio.sesion() ?? (await servicio.consultar());
  } catch {
    // Solo un 401 significa que no hay sesión; un 429 o un fallo del servidor, no.
    return router.parseUrl('/sin-conexion');
  }
  if (!sesion) {
    if (estado.url !== '/') servicio.destino = estado.url;
    return router.parseUrl('/ingresar');
  }
  if (sesion.mfaPendiente && estado.url !== '/mfa') return router.parseUrl('/mfa');
  return true;
};

export const sinSesion: CanActivateFn = async () => {
  const router = inject(Router);
  return (await sesionActual(inject(SesionService))) ? router.parseUrl('/') : true;
};

export const soloPlataforma: CanActivateFn = async () => {
  const router = inject(Router);
  const sesion = await sesionActual(inject(SesionService));
  return sesion?.esPlataforma ? true : router.parseUrl('/');
};

/** Pantallas de empresa: carga los permisos y, si se pide uno, lo comprueba (HU-002). */
export function deEmpresa(modulo?: Modulo, operacion: Operacion = 'consultar'): CanActivateFn {
  return async () => {
    const router = inject(Router);
    const acceso = inject(AccesoService);
    const sesion = await sesionActual(inject(SesionService));
    if (!sesion) return router.parseUrl('/ingresar');
    if (sesion.esPlataforma) return router.parseUrl('/plataforma/empresas');
    try {
      await acceso.cargar();
    } catch {
      return router.parseUrl('/sin-conexion');
    }
    return !modulo || acceso.puede(modulo, operacion) ? true : router.parseUrl('/sin-acceso');
  };
}
