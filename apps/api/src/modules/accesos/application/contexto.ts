import type { Modulo } from '../../empresas';
import type { Alcance, Efectivos } from '../domain/permisos';

/** Quién hace la petición y qué puede, resuelto en la propia petición (HU-009 CA4). */
export interface ContextoAcceso {
  usuarioId: string;
  empresaId: string;
  /** Alcance del permiso que exige la ruta; null si solo exige el módulo habilitado. */
  alcance: Alcance | null;
  efectivos: Efectivos;
  modulos: Modulo[];
}
