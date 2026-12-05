import type { Readable } from 'node:stream';

/** Almacenamiento privado de archivos (D-14). Las claves se arman con `claveTenant()`. */
export abstract class Almacen {
  abstract guardar(clave: string, contenido: Buffer, tipo: string): Promise<void>;
  abstract leer(clave: string): Promise<Readable>;
  abstract eliminar(clave: string): Promise<void>;
  /** Falla si el almacenamiento no responde (HU-075 CA4). */
  abstract comprobar(): Promise<void>;
}
