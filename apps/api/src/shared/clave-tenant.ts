const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(valor: string): boolean {
  return UUID.test(valor);
}

/**
 * Clave separada por empresa para archivos, caché, colas y exportaciones (HU-005 CA4).
 * Las partes no pueden contener separadores ni salir del prefijo de la empresa.
 */
export function claveTenant(empresaId: string, ...partes: string[]): string {
  if (!esUuid(empresaId)) throw new Error('empresaId inválido');
  if (partes.length === 0) throw new Error('La clave requiere al menos una parte');
  for (const parte of partes) {
    if (!/^[\w.-]+$/.test(parte) || parte === '.' || parte === '..') {
      throw new Error(`Parte de clave inválida: ${parte}`);
    }
  }
  return ['empresa', empresaId.toLowerCase(), ...partes].join('/');
}
