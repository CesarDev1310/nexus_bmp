import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { subarbol } from '../domain/arbol';
import { RepositorioOrganizacion } from './repositorio-organizacion';

export interface Integrante {
  nombre: string;
  areaId: string | null;
}

/**
 * Consultas del organigrama para los módulos de negocio, dentro de la transacción de quien
 * llama. No expone correos ni datos de cuenta.
 */
@Injectable()
export class DirectorioService {
  constructor(private readonly repositorio: RepositorioOrganizacion) {}

  async integrantes(trx: Transaccion, ids?: string[]): Promise<Map<string, Integrante>> {
    if (ids?.length === 0) return new Map();
    const personas = await this.repositorio.personas(trx, ids);
    return new Map(
      personas.map((p) => [p.id, { nombre: `${p.nombres} ${p.apellidos}`, areaId: p.areaId }]),
    );
  }

  async nombresDeAreas(trx: Transaccion): Promise<Map<string, string>> {
    return new Map((await this.repositorio.areas(trx)).map((a) => [a.id, a.nombre]));
  }

  /** Las que admiten operaciones nuevas. */
  async areasActivas(trx: Transaccion): Promise<Map<string, string>> {
    const areas = (await this.repositorio.areas(trx)).filter((a) => a.activa);
    return new Map(areas.map((a) => [a.id, a.nombre]));
  }

  /** Jefes desde el área hacia la raíz; null donde el área no tiene jefe (HU-013). */
  async jefesDesde(trx: Transaccion, areaId: string | null): Promise<(string | null)[]> {
    const areas = new Map((await this.repositorio.areas(trx)).map((a) => [a.id, a]));
    const jefes: (string | null)[] = [];
    let actual = areaId ? areas.get(areaId) : undefined;
    while (actual) {
      jefes.push(actual.jefeId);
      actual = actual.padreId ? areas.get(actual.padreId) : undefined;
    }
    return jefes;
  }

  /** Alcance "área" de la sección 3: la propia y las que dirige, con sus subáreas. */
  async areasVisibles(trx: Transaccion, usuarioId: string): Promise<string[]> {
    const areas = await this.repositorio.areas(trx);
    const propia = (await this.repositorio.persona(trx, usuarioId))?.areaId;
    const raices = areas.filter((a) => a.jefeId === usuarioId).map((a) => a.id);
    if (propia) raices.push(propia);
    const nodos = areas.map((a) => ({ id: a.id, padreId: a.padreId }));
    return [...new Set(raices.flatMap((id) => [...subarbol(nodos, id)]))];
  }
}
