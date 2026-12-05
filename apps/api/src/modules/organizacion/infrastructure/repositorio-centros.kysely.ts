import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type CentroCosto,
  type DatosCentro,
  RepositorioCentros,
} from '../application/repositorio-centros';
import type { Guardado } from '../application/repositorio-organizacion';

const COLUMNAS = sql`id, codigo, nombre, area_id as "areaId", activo, version`;

@Injectable()
export class RepositorioCentrosKysely extends RepositorioCentros {
  async listar(trx: Transaccion): Promise<CentroCosto[]> {
    const { rows } = await sql<CentroCosto>`
      select ${COLUMNAS} from centro_costo order by codigo`.execute(trx);
    return rows;
  }

  async buscar(trx: Transaccion, id: string): Promise<CentroCosto | null> {
    const { rows } = await sql<CentroCosto>`
      select ${COLUMNAS} from centro_costo where id = ${id}`.execute(trx);
    return rows[0] ?? null;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosCentro,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      insert into centro_costo (id, empresa_id, codigo, nombre, area_id, activo, creado_por,
        fecha_creacion)
      values (${id}, ${empresaId}, ${datos.codigo}, ${datos.nombre}, ${datos.areaId},
        ${datos.activo}, ${actorId}, ${ahora})
      on conflict do nothing`.execute(trx);
    return numAffectedRows === 1n;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosCentro,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado> {
    try {
      const { numAffectedRows } = await sql`
        update centro_costo set codigo = ${datos.codigo}, nombre = ${datos.nombre},
          area_id = ${datos.areaId}, activo = ${datos.activo}, modificado_por = ${actorId},
          fecha_modificacion = ${ahora}, version = version + 1
        where id = ${id} and version = ${version}`.execute(trx);
      return numAffectedRows === 1n ? 'ok' : 'version';
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return 'duplicado';
      throw error;
    }
  }

  async eliminar(trx: Transaccion, id: string): Promise<void> {
    await sql`delete from centro_costo where id = ${id}`.execute(trx);
  }
}
