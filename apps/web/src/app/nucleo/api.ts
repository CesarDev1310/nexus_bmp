import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from '../sesion/sesion.service';

export interface Fallo {
  estado: number;
  codigo: string;
  mensaje: string;
  /** Campo al que corresponde, si el servidor lo indica. */
  campo: string | null;
}

export function falloDe(error: unknown): Fallo {
  if (error instanceof HttpErrorResponse) {
    const cuerpo = error.error as Partial<Fallo> | null;
    if (cuerpo?.mensaje) {
      return {
        estado: error.status,
        codigo: cuerpo.codigo ?? '',
        mensaje: cuerpo.mensaje,
        campo: cuerpo.campo ?? null,
      };
    }
    if (error.status > 0) {
      return {
        estado: error.status,
        codigo: '',
        mensaje: 'No se pudo completar la operación. Intente nuevamente.',
        campo: null,
      };
    }
  }
  return {
    estado: 0,
    codigo: 'SIN_CONEXION',
    mensaje: 'No se pudo conectar. Intente nuevamente.',
    campo: null,
  };
}

export type Consulta = Record<string, string | number | boolean | null | undefined>;

export interface Pagina<T> {
  elementos: T[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface Archivo {
  /** 200 trae el archivo; 202, que se genera aparte. */
  estado: number;
  contenido: Blob;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  get<T>(ruta: string, consulta: Consulta = {}): Promise<T> {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(consulta)) {
      if (valor !== null && valor !== undefined && valor !== '') {
        params = params.set(clave, valor);
      }
    }
    return firstValueFrom(this.http.get<T>(`${API}${ruta}`, { params }));
  }

  /** Recorre todas las páginas: para listas de selección, no para tablas. */
  async todos<T>(ruta: string, consulta: Consulta = {}): Promise<T[]> {
    const elementos: T[] = [];
    for (let pagina = 1; ; pagina += 1) {
      const parte = await this.get<Pagina<T>>(ruta, { ...consulta, pagina, tamano: 100 });
      elementos.push(...parte.elementos);
      if (parte.elementos.length === 0 || elementos.length >= parte.total) return elementos;
    }
  }

  /** La clave de idempotencia hace que repetir la petición no duplique (sección 2.2). */
  post<T = void>(ruta: string, cuerpo: object = {}, clave?: string): Promise<T> {
    const headers: Record<string, string> = clave ? { 'Idempotency-Key': clave } : {};
    return firstValueFrom(this.http.post<T>(`${API}${ruta}`, cuerpo, { headers }));
  }

  put<T = void>(ruta: string, cuerpo: object): Promise<T> {
    return firstValueFrom(this.http.put<T>(`${API}${ruta}`, cuerpo));
  }

  delete<T = void>(ruta: string): Promise<T> {
    return firstValueFrom(this.http.delete<T>(`${API}${ruta}`));
  }

  async archivo(ruta: string, cuerpo?: object): Promise<Archivo> {
    const opciones = { responseType: 'blob', observe: 'response' } as const;
    try {
      const respuesta = await firstValueFrom(
        cuerpo
          ? this.http.post(`${API}${ruta}`, cuerpo, opciones)
          : this.http.get(`${API}${ruta}`, opciones),
      );
      return { estado: respuesta.status, contenido: respuesta.body as Blob };
    } catch (error) {
      // Con `responseType: blob` el cuerpo del error también llega como archivo.
      if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
        const texto = await error.error.text();
        throw new HttpErrorResponse({
          status: error.status,
          error: texto.startsWith('{') ? (JSON.parse(texto) as object) : null,
        });
      }
      throw error;
    }
  }
}

export function guardarArchivo(contenido: Blob, nombre: string): void {
  const url = URL.createObjectURL(contenido);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}
