import { readFileSync } from 'node:fs';

/** Puerto hacia el gestor de secretos (HU-077 CA5). */
export abstract class SecretsProvider {
  abstract obtener(nombre: string): string;
}

/**
 * Lee `NOMBRE_FILE` (secreto montado como archivo) o, en su defecto, la variable `NOMBRE`.
 * El adaptador del gestor de secretos de nube está pendiente de elegir proveedor.
 */
export class EnvSecretsProvider extends SecretsProvider {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {
    super();
  }

  obtener(nombre: string): string {
    const archivo = this.env[`${nombre}_FILE`];
    const valor = archivo ? readFileSync(archivo, 'utf8').trim() : this.env[nombre];
    if (!valor) {
      throw new Error(`Falta el secreto ${nombre}`);
    }
    return valor;
  }
}
