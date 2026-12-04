import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API, SesionService } from './sesion.service';

const SIN_RENOVACION = ['login', 'mfa', 'refresh', 'logout'].map((r) => `${API}/auth/${r}`);

/**
 * Añade la cabecera contra CSRF y, ante un 401 por token de acceso vencido, renueva una vez
 * y repite. Si la renovación falla, la sesión terminó.
 */
export const sesionInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const sesion = inject(SesionService);
  const conCabecera = peticion.clone({ setHeaders: { 'X-Nexus-CSRF': '1' } });

  return siguiente(conCabecera).pipe(
    catchError((error: unknown) => {
      const expirado =
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !SIN_RENOVACION.includes(peticion.url);
      if (!expirado) return throwError(() => error);

      return from(sesion.renovar()).pipe(
        // Un fallo de red o un 429 al renovar no significa que la sesión haya terminado.
        catchError((fallo: unknown) =>
          throwError(() =>
            fallo instanceof HttpErrorResponse && fallo.status !== 401 ? fallo : error,
          ),
        ),
        switchMap(() => siguiente(conCabecera)),
      );
    }),
  );
};
