import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

export interface Sesion {
  usuario: { id: string; nombres: string; apellidos: string; correo: string };
  empresa: { id: string; nombreComercial: string };
  expiraEnSegundos: number;
  limitadaPorDuracionMaxima: boolean;
}

export const API = '/api/v1';

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly estado = signal<Sesion | null>(null);
  readonly sesion = this.estado.asReadonly();
  /** Mensaje para la pantalla de ingreso, por ejemplo tras expirar. */
  readonly aviso = signal<string | null>(null);

  private renovacion: Promise<void> | null = null;

  async iniciar(correo: string, password: string): Promise<void> {
    this.estado.set(
      await firstValueFrom(this.http.post<Sesion>(`${API}/auth/login`, { correo, password })),
    );
    this.aviso.set(null);
    await this.router.navigateByUrl('/');
  }

  /** Estado según el servidor, sin contar como actividad. `null` si no hay sesión. */
  async consultar(): Promise<Sesion | null> {
    try {
      const sesion = await firstValueFrom(this.http.get<Sesion>(`${API}/auth/sesion`));
      this.estado.set(sesion);
      return sesion;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) return null;
      throw error;
    }
  }

  async continuar(): Promise<void> {
    this.estado.set(await firstValueFrom(this.http.post<Sesion>(`${API}/auth/continuar`, {})));
  }

  /** Una sola renovación a la vez, compartida por las peticiones que la esperan. */
  renovar(): Promise<void> {
    this.renovacion ??= firstValueFrom(this.http.post<void>(`${API}/auth/refresh`, {})).finally(
      () => (this.renovacion = null),
    );
    return this.renovacion;
  }

  async cerrar(): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${API}/auth/logout`, {}));
    await this.salir(null);
  }

  async salir(aviso: string | null): Promise<void> {
    this.estado.set(null);
    this.aviso.set(aviso);
    await this.router.navigateByUrl('/ingresar');
  }

  expirar(): Promise<void> {
    return this.salir('Su sesión expiró. Ingrese nuevamente.');
  }
}
