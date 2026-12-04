import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { sesionInterceptor } from './sesion.interceptor';

describe('sesionInterceptor', () => {
  let http: HttpClient;
  let servidor: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    servidor = TestBed.inject(HttpTestingController);
  });

  afterEach(() => servidor.verify());

  const caducado = { status: 401, statusText: 'Unauthorized' };
  const siguienteTurno = () => new Promise((resolver) => setTimeout(resolver));

  function pedir(): Promise<unknown> {
    return firstValueFrom(http.get('/api/v1/auth/sesion')).catch(
      (error: { status: number }) => error.status,
    );
  }

  it('renueva una vez ante un 401 y repite la petición', async () => {
    const resultado = pedir();
    servidor.expectOne('/api/v1/auth/sesion').flush(null, caducado);

    const renovacion = servidor.expectOne('/api/v1/auth/refresh');
    expect(renovacion.request.headers.get('X-Nexus-CSRF')).toBe('1');
    renovacion.flush(null, { status: 204, statusText: 'No Content' });
    await siguienteTurno();
    servidor.expectOne('/api/v1/auth/sesion').flush({ ok: true });

    expect(await resultado).toEqual({ ok: true });
  });

  it.each([
    [401, 401],
    [429, 429],
    [503, 503],
  ])('si la renovación responde %i, la petición falla con %i', async (renovacion, esperado) => {
    const resultado = pedir();
    servidor.expectOne('/api/v1/auth/sesion').flush(null, caducado);
    servidor
      .expectOne('/api/v1/auth/refresh')
      .flush(null, { status: renovacion, statusText: 'Error' });

    expect(await resultado).toBe(esperado);
  });
});
