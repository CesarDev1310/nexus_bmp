import { Injectable } from '@nestjs/common';
import { type Generated, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type DatosRol, RepositorioAccesos, type Rol } from '../application/repositorio-accesos';
import type { ClaveRol, Especial, Permiso, RolBase, RolPredefinido } from '../domain/permisos';

interface Tablas {
  rol: {
    id: Generated<string>;
    empresa_id: string;
    nombre: string;
    clave: ClaveRol | null;
    permisos: Permiso[];
    especiales: Especial[];
    creado_por: string | null;
    modificado_por: string | null;
    fecha_modificacion: Date | null;
    version: Generated<number>;
  };
  usuario_rol: { empresa_id: string; usuario_id: string; rol_id: string };
}

// Los arreglos JSON viajan como texto: `pg` convertiría un arreglo en tipo SQL.
const json = (valor: unknown) => sql<Permiso[]>`${JSON.stringify(valor)}::jsonb`;

@Injectable()
export class RepositorioAccesosKysely extends RepositorioAccesos {
  async crearPredefinidos(
    trx: Transaccion,
    empresaId: string,
    roles: readonly RolPredefinido[],
  ): Promise<void> {
    await tablas<Tablas>(trx)
      .insertInto('rol')
      .values(
        roles.map((r) => ({
          empresa_id: empresaId,
          nombre: r.nombre,
          clave: r.clave,
          permisos: json(r.permisos),
          especiales: r.especiales,
          creado_por: null,
          modificado_por: null,
          fecha_modificacion: null,
        })),
      )
      .onConflict((o) => o.doNothing())
      .execute();
  }

  roles(trx: Transaccion): Promise<Rol[]> {
    return this.consultar(trx);
  }

  async rol(trx: Transaccion, id: string): Promise<Rol | null> {
    return (await this.consultar(trx, id))[0] ?? null;
  }

  async insertarRol(
    trx: Transaccion,
    empresaId: string,
    id: string,
    datos: DatosRol,
    actorId: string,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('rol')
      .values({
        id,
        empresa_id: empresaId,
        nombre: datos.nombre,
        clave: null,
        permisos: json(datos.permisos),
        especiales: datos.especiales,
        creado_por: actorId,
        modificado_por: null,
        fecha_modificacion: null,
      })
      .onConflict((o) => o.doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  async actualizarRol(
    trx: Transaccion,
    id: string,
    version: number,
    datos: DatosRol,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'> {
    try {
      const resultado = await tablas<Tablas>(trx)
        .updateTable('rol')
        .set({
          nombre: datos.nombre,
          permisos: json(datos.permisos),
          especiales: datos.especiales,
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

  async eliminarRol(trx: Transaccion, id: string): Promise<void> {
    await tablas<Tablas>(trx).deleteFrom('rol').where('id', '=', id).execute();
  }

  async asignaciones(trx: Transaccion, usuarioIds?: string[]): Promise<Map<string, RolBase[]>> {
    const resultado = new Map<string, RolBase[]>();
    if (usuarioIds?.length === 0) return resultado;
    let consulta = tablas<Tablas>(trx)
      .selectFrom('usuario_rol as ur')
      .innerJoin('rol as r', 'r.id', 'ur.rol_id')
      .select(['ur.usuario_id', 'r.id', 'r.clave', 'r.nombre', 'r.permisos', 'r.especiales'])
      .orderBy('r.nombre');
    if (usuarioIds) consulta = consulta.where('ur.usuario_id', 'in', usuarioIds);
    for (const { usuario_id, ...rol } of await consulta.execute()) {
      resultado.set(usuario_id, [...(resultado.get(usuario_id) ?? []), rol]);
    }
    return resultado;
  }

  async reemplazarRoles(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    rolIds: string[],
  ): Promise<void> {
    const db = tablas<Tablas>(trx);
    await db.deleteFrom('usuario_rol').where('usuario_id', '=', usuarioId).execute();
    if (rolIds.length === 0) return;
    await db
      .insertInto('usuario_rol')
      .values(
        rolIds.map((rolId) => ({ empresa_id: empresaId, usuario_id: usuarioId, rol_id: rolId })),
      )
      .execute();
  }

  async bloquearAdministracion(trx: Transaccion, empresaId: string): Promise<void> {
    await sql`select pg_advisory_xact_lock(hashtext(${`administradores:${empresaId}`}))`.execute(
      trx,
    );
  }

  private async consultar(trx: Transaccion, id?: string): Promise<Rol[]> {
    let consulta = tablas<Tablas>(trx)
      .selectFrom('rol as r')
      .select(['r.id', 'r.clave', 'r.nombre', 'r.permisos', 'r.especiales', 'r.version'])
      .select((o) =>
        o
          .selectFrom('usuario_rol as ur')
          .whereRef('ur.rol_id', '=', 'r.id')
          .select(o.fn.countAll<string>().as('n'))
          .as('usuarios'),
      )
      .orderBy('r.nombre');
    if (id) consulta = consulta.where('r.id', '=', id);
    return (await consulta.execute()).map((fila) => ({ ...fila, usuarios: Number(fila.usuarios) }));
  }
}
