import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type CambiosTipo, type Guardado, RepositorioTipos } from '../application/repositorios';
import type { Flujo } from '../domain/flujo';
import type { Formulario, Sistema, TipoSolicitud } from '../domain/solicitud';
import type { Tablas } from './tablas';

const aTipo = (f: Selectable<Tablas['tipo_solicitud']>): TipoSolicitud => ({
  id: f.id,
  sistema: f.sistema,
  nombre: f.nombre,
  activo: f.activo,
  versionActual: f.version_actual,
  flujoActual: f.flujo_actual,
  version: f.version,
});

@Injectable()
export class RepositorioTiposKysely extends RepositorioTipos {
  async listar(trx: Transaccion): Promise<TipoSolicitud[]> {
    const filas = await tablas<Tablas>(trx)
      .selectFrom('tipo_solicitud')
      .selectAll()
      .orderBy('nombre')
      .execute();
    return filas.map(aTipo);
  }

  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<TipoSolicitud | null> {
    const consulta = tablas<Tablas>(trx)
      .selectFrom('tipo_solicitud')
      .selectAll()
      .where('id', '=', id);
    const fila = await (bloquear ? consulta.forNoKeyUpdate() : consulta).executeTakeFirst();
    return fila ? aTipo(fila) : null;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    nombre: string,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('tipo_solicitud')
      .values({
        id,
        empresa_id: empresaId,
        nombre,
        flujo_actual: null,
        creado_por: actorId,
        fecha_creacion: ahora,
        modificado_por: null,
        fecha_modificacion: null,
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  async insertarSistema(
    trx: Transaccion,
    empresaId: string,
    id: string,
    sistema: Sistema,
    nombre: string,
    ahora: Date,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('tipo_solicitud')
      .values({
        id,
        empresa_id: empresaId,
        sistema,
        nombre,
        flujo_actual: null,
        creado_por: null,
        fecha_creacion: ahora,
        modificado_por: null,
        fecha_modificacion: null,
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    cambios: CambiosTipo,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado> {
    try {
      const resultado = await tablas<Tablas>(trx)
        .updateTable('tipo_solicitud')
        .set({
          nombre: cambios.nombre,
          activo: cambios.activo,
          version_actual: cambios.versionActual,
          flujo_actual: cambios.flujoActual,
          modificado_por: actorId,
          fecha_modificacion: ahora,
          version: version + 1,
        })
        .where('id', '=', id)
        .where('version', '=', version)
        .executeTakeFirst();
      return Number(resultado.numUpdatedRows) === 1 ? 'ok' : 'version';
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return 'duplicado';
      throw error;
    }
  }

  async insertarFormulario(
    trx: Transaccion,
    empresaId: string,
    tipoId: string,
    numero: number,
    formulario: Formulario,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('tipo_version')
      .values({
        empresa_id: empresaId,
        tipo_id: tipoId,
        numero,
        campos: JSON.stringify(formulario.campos),
        adjuntos: JSON.stringify(formulario.adjuntos),
        creado_por: actorId,
        fecha_creacion: ahora,
      })
      .execute();
  }

  async formulario(trx: Transaccion, tipoId: string, numero: number): Promise<Formulario> {
    return tablas<Tablas>(trx)
      .selectFrom('tipo_version')
      .select(['campos', 'adjuntos'])
      .where('tipo_id', '=', tipoId)
      .where('numero', '=', numero)
      .executeTakeFirstOrThrow();
  }

  async insertarFlujo(
    trx: Transaccion,
    empresaId: string,
    tipoId: string,
    numero: number,
    { etapas, rutas }: Flujo,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('flujo_version')
      .values({
        empresa_id: empresaId,
        tipo_id: tipoId,
        numero,
        etapas: JSON.stringify(etapas),
        rutas: JSON.stringify(rutas),
        creado_por: actorId,
        fecha_creacion: ahora,
      })
      .execute();
  }

  async flujo(trx: Transaccion, tipoId: string, numero: number): Promise<Flujo> {
    return tablas<Tablas>(trx)
      .selectFrom('flujo_version')
      .select(['etapas', 'rutas'])
      .where('tipo_id', '=', tipoId)
      .where('numero', '=', numero)
      .executeTakeFirstOrThrow();
  }
}
