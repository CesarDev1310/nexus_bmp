import { Injectable } from '@nestjs/common';
import { type Generated, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import {
  type AlertaOrganizacion,
  type Area,
  type Cargo,
  type DatosArea,
  type DatosCargo,
  type DatosPersona,
  type Guardado,
  type Persona,
  RepositorioOrganizacion,
} from '../application/repositorio-organizacion';

interface Auditable {
  creado_por: string | null;
  modificado_por: string | null;
  fecha_modificacion: Date | null;
  version: Generated<number>;
}

interface Tablas {
  area: Auditable & {
    id: string;
    empresa_id: string;
    nombre: string;
    padre_id: string | null;
    jefe_id: string | null;
    activa: boolean;
  };
  cargo: Auditable & {
    id: string;
    empresa_id: string;
    nombre: string;
    superior_id: string | null;
    activo: boolean;
  };
  usuario: Auditable & {
    anonimizado_en: Generated<Date | null>;
    id: string;
    empresa_id: string;
    nombres: string;
    apellidos: string;
    area_id: string | null;
    cargo_id: string | null;
    fecha_creacion: Generated<Date>;
  };
  alerta_organizacion: {
    id: Generated<string>;
    empresa_id: string;
    usuario_id: string;
    pendientes: string[];
    motivo: string;
    fecha_creacion: Date;
    resuelta_en: Date | null;
    resuelta_por: string | null;
  };
}

const alta = (actorId: string) => ({
  creado_por: actorId,
  modificado_por: null,
  fecha_modificacion: null,
});

const cambio = (version: number, actorId: string, ahora: Date) => ({
  modificado_por: actorId,
  fecha_modificacion: ahora,
  version: version + 1,
});

async function guardar(actualizar: () => Promise<bigint>): Promise<Guardado> {
  try {
    return Number(await actualizar()) === 1 ? 'ok' : 'version';
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'duplicado';
    throw error;
  }
}

@Injectable()
export class RepositorioOrganizacionKysely extends RepositorioOrganizacion {
  async bloquearJerarquia(trx: Transaccion, empresaId: string): Promise<void> {
    await sql`select pg_advisory_xact_lock(hashtext(${`jerarquia:${empresaId}`}))`.execute(trx);
  }

  async areas(trx: Transaccion): Promise<Area[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('area')
      .selectAll()
      .orderBy('nombre')
      .execute();
    return filas.map((f) => ({
      id: f.id,
      nombre: f.nombre,
      padreId: f.padre_id,
      jefeId: f.jefe_id,
      activa: f.activa,
      version: f.version,
    }));
  }

  async insertarArea(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosArea,
    actorId: string,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('area')
      .values({
        id,
        empresa_id: empresaId,
        nombre: datos.nombre,
        padre_id: datos.padreId,
        jefe_id: datos.jefeId,
        activa: datos.activa,
        ...alta(actorId),
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  actualizarArea(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosArea,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado> {
    return guardar(async () => {
      const resultado = await tablas<Tablas>(trx)
        .updateTable('area')
        .set({
          nombre: datos.nombre,
          padre_id: datos.padreId,
          jefe_id: datos.jefeId,
          activa: datos.activa,
          ...cambio(version, actorId, ahora),
        })
        .where('id', '=', id)
        .where('version', '=', version)
        .executeTakeFirst();
      return resultado.numUpdatedRows;
    });
  }

  async cargos(trx: Transaccion): Promise<Cargo[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('cargo')
      .selectAll()
      .orderBy('nombre')
      .execute();
    return filas.map((f) => ({
      id: f.id,
      nombre: f.nombre,
      superiorId: f.superior_id,
      activo: f.activo,
      version: f.version,
    }));
  }

  async insertarCargo(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosCargo,
    actorId: string,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('cargo')
      .values({
        id,
        empresa_id: empresaId,
        nombre: datos.nombre,
        superior_id: datos.superiorId,
        activo: datos.activo,
        ...alta(actorId),
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  actualizarCargo(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosCargo,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado> {
    return guardar(async () => {
      const resultado = await tablas<Tablas>(trx)
        .updateTable('cargo')
        .set({
          nombre: datos.nombre,
          superior_id: datos.superiorId,
          activo: datos.activo,
          ...cambio(version, actorId, ahora),
        })
        .where('id', '=', id)
        .where('version', '=', version)
        .executeTakeFirst();
      return resultado.numUpdatedRows;
    });
  }

  async personas(trx: Transaccion, ids?: string[]): Promise<Persona[]> {
    if (ids?.length === 0) return [];
    let consulta = tablas<Tablas>(trx)
      .selectFrom('usuario')
      .selectAll()
      .orderBy('fecha_creacion', 'desc')
      .orderBy('id');
    if (ids) consulta = consulta.where('id', 'in', ids);
    return (await consulta.execute()).map((f) => ({
      id: f.id,
      nombres: f.nombres,
      apellidos: f.apellidos,
      areaId: f.area_id,
      cargoId: f.cargo_id,
      fechaCreacion: f.fecha_creacion,
      version: f.version,
      anonimizadoEn: f.anonimizado_en,
    }));
  }

  async persona(trx: Transaccion, id: string): Promise<Persona | null> {
    return (await this.personas(trx, [id]))[0] ?? null;
  }

  async anonimizarPersona(trx: Transaccion, id: string, ahora: Date): Promise<void> {
    await tablas<Tablas>(trx)
      .updateTable('usuario')
      .set((o) => ({
        nombres: 'Usuario',
        apellidos: `anonimizado ${id.slice(0, 8)}`,
        cargo_id: null,
        anonimizado_en: ahora,
        fecha_modificacion: ahora,
        version: o('version', '+', 1),
      }))
      .where('id', '=', id)
      .execute();
  }

  async insertarPersona(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosPersona,
    actorId: string,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('usuario')
      .values({
        id,
        empresa_id: empresaId,
        nombres: datos.nombres,
        apellidos: datos.apellidos,
        area_id: datos.areaId,
        cargo_id: datos.cargoId,
        ...alta(actorId),
      })
      .execute();
  }

  async actualizarPersona(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosPersona,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .updateTable('usuario')
      .set({
        nombres: datos.nombres,
        apellidos: datos.apellidos,
        area_id: datos.areaId,
        cargo_id: datos.cargoId,
        ...cambio(version, actorId, ahora),
      })
      .where('id', '=', id)
      .where('version', '=', version)
      .executeTakeFirst();
    return Number(resultado.numUpdatedRows) === 1;
  }

  async alertas(trx: Transaccion): Promise<AlertaOrganizacion[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('alerta_organizacion')
      .selectAll()
      .orderBy('fecha_creacion', 'desc')
      .execute();
    return filas.map((f) => ({
      id: f.id,
      usuarioId: f.usuario_id,
      pendientes: f.pendientes,
      motivo: f.motivo,
      fechaCreacion: f.fecha_creacion,
      resueltaEn: f.resuelta_en,
    }));
  }

  async insertarAlerta(
    trx: Transaccion,
    empresaId: string,
    alerta: Pick<AlertaOrganizacion, 'usuarioId' | 'pendientes' | 'motivo' | 'fechaCreacion'>,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('alerta_organizacion')
      .values({
        empresa_id: empresaId,
        usuario_id: alerta.usuarioId,
        pendientes: alerta.pendientes,
        motivo: alerta.motivo,
        fecha_creacion: alerta.fechaCreacion,
        resuelta_en: null,
        resuelta_por: null,
      })
      .execute();
  }

  async resolverAlerta(
    trx: Transaccion,
    id: string,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .updateTable('alerta_organizacion')
      .set({ resuelta_en: ahora, resuelta_por: actorId })
      .where('id', '=', id)
      .where('resuelta_en', 'is', null)
      .executeTakeFirst();
    return Number(resultado.numUpdatedRows) === 1;
  }
}
