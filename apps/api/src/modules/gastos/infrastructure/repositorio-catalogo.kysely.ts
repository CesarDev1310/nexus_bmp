import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type ClaseCatalogo,
  type DatosCatalogo,
  type ElementoCatalogo,
  RepositorioCatalogoGasto,
} from '../application/repositorios';

const COLUMNAS = sql`id, clase, nombre, tipo_id as "tipoId", activo, version`;

@Injectable()
export class RepositorioCatalogoGastoKysely extends RepositorioCatalogoGasto {
  async listar(trx: Transaccion): Promise<ElementoCatalogo[]> {
    const { rows } = await sql<ElementoCatalogo>`
      select ${COLUMNAS} from catalogo_gasto order by lower(nombre), id`.execute(trx);
    return rows;
  }

  async buscar(trx: Transaccion, id: string): Promise<ElementoCatalogo | null> {
    const { rows } = await sql<ElementoCatalogo>`
      select ${COLUMNAS} from catalogo_gasto where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    clase: ClaseCatalogo,
    d: DatosCatalogo,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      insert into catalogo_gasto (id, empresa_id, clase, nombre, tipo_id, activo, creado_por,
        fecha_creacion)
      values (${id}, ${empresaId}, ${clase}, ${d.nombre}, ${d.tipoId}, ${d.activo}, ${actorId},
        ${ahora})
      on conflict do nothing`.execute(trx);
    return numAffectedRows === 1n;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    d: DatosCatalogo,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'> {
    try {
      const { numAffectedRows } = await sql`
        update catalogo_gasto set nombre = ${d.nombre}, tipo_id = ${d.tipoId},
          activo = ${d.activo}, modificado_por = ${actorId}, fecha_modificacion = ${ahora},
          version = version + 1
        where id = ${id} and version = ${version}`.execute(trx);
      return numAffectedRows === 1n ? 'ok' : 'version';
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return 'duplicado';
      throw error;
    }
  }
}
