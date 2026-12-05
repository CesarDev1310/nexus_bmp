import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  provideRouter,
  type RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { conSesion } from './sesion.guard';

describe('conSesion', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function destino(status: number): Promise<string> {
    const resultado = TestBed.runInInjectionContext(() =>
      conSesion({} as ActivatedRouteSnapshot, { url: '/cuenta' } as RouterStateSnapshot),
    ) as Promise<UrlTree>;
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/auth/sesion')
      .flush(null, { status, statusText: 'Error' });
    return (await resultado).toString();
  }

  it('sin sesión lleva a ingresar', async () => {
    expect(await destino(401)).toBe('/ingresar');
  });

  it.each([429, 500])('ante un %i no da la sesión por perdida', async (status) => {
    expect(await destino(status)).toBe('/sin-conexion');
  });
});
