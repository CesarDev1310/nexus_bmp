import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { patronBusqueda } from '../../../shared/paginacion';
import {
  type CuentaGuardada,
  type FiltroProveedores,
  type Guardado,
  RepositorioProveedores,
} from '../application/repositorios';
import type { DatosProveedor, Proveedor } from '../domain/proveedor';

/** La cuenta cifrada nunca se lee: nadie la necesita todavía. */
const COLUMNAS = sql`id, razon_social as "razonSocial", identificador, pais, rubro,
  contacto_nombre as "contactoNombre", contacto_correo as "contactoCorreo",
  contacto_telefono as "contactoTelefono", condiciones_pago as "condicionesPago",
  cuenta_final as "cuentaFinal", activo, version`;

@Injectable()
export class RepositorioProveedoresKysely extends RepositorioProveedores {
  async listar(
    trx: Transaccion,
    filtro: FiltroProveedores,
    limite: number,
    desde: number,
  ): Promise<{ proveedores: Proveedor[]; total: number }> {
    const condiciones: RawBuilder<unknown>[] = [sql`true`];
    if (filtro.buscar) {
      const patron = patronBusqueda(filtro.buscar);
      condiciones.push(sql`(razon_social ilike ${patron} or identificador ilike ${patron})`);
    }
    if (filtro.activo !== undefined) condiciones.push(sql`activo = ${filtro.activo}`);
    const donde = sql.join(condiciones, sql` and `);
    const { rows } = await sql<Proveedor>`
      select ${COLUMNAS} from proveedor where ${donde}
      order by lower(razon_social), id limit ${limite} offset ${desde}`.execute(trx);
    const cuenta = await sql<{ total: number }>`
      select count(*)::int as total from proveedor where ${donde}`.execute(trx);
    return { proveedores: rows, total: cuenta.rows[0].total };
  }

  async buscar(trx: Transaccion, id: string): Promise<Proveedor | null> {
    return (await this.varios(trx, [id]))[0] ?? null;
  }

  async varios(trx: Transaccion, ids: string[]): Promise<Proveedor[]> {
    const { rows } = await sql<Proveedor>`
      select ${COLUMNAS} from proveedor where id = any(${ids}::uuid[])`.execute(trx);
    return rows;
  }

  async insertar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    d: DatosProveedor,
    cuenta: CuentaGuardada,
    actorId: string,
    ahora: Date,
  ): Promise<boolean> {
    const { numAffectedRows } = await sql`
      insert into proveedor (id, empresa_id, razon_social, identificador, pais, rubro,
        contacto_nombre, contacto_correo, contacto_telefono, condiciones_pago, cuenta_cifrada,
        cuenta_final, activo, creado_por, fecha_creacion)
      values (${id}, ${empresaId}, ${d.razonSocial}, ${d.identificador}, ${d.pais}, ${d.rubro},
        ${d.contactoNombre}, ${d.contactoCorreo}, ${d.contactoTelefono}, ${d.condicionesPago},
        ${cuenta.cifrada}, ${cuenta.final}, ${d.activo}, ${actorId}, ${ahora})
      on conflict do nothing`.execute(trx);
    return numAffectedRows === 1n;
  }

  async actualizar(
    trx: Transaccion,
    id: string,
    version: number,
    d: DatosProveedor,
    cuenta: CuentaGuardada | undefined,
    actorId: string,
    ahora: Date,
  ): Promise<Guardado> {
    const conCuenta = cuenta
      ? sql`cuenta_cifrada = ${cuenta.cifrada}, cuenta_final = ${cuenta.final},`
      : sql``;
    try {
      const { numAffectedRows } = await sql`
        update proveedor set razon_social = ${d.razonSocial}, identificador = ${d.identificador},
          pais = ${d.pais}, rubro = ${d.rubro}, contacto_nombre = ${d.contactoNombre},
          contacto_correo = ${d.contactoCorreo}, contacto_telefono = ${d.contactoTelefono},
          condiciones_pago = ${d.condicionesPago}, activo = ${d.activo}, ${conCuenta}
          modificado_por = ${actorId}, fecha_modificacion = ${ahora}, version = version + 1
        where id = ${id} and version = ${version}`.execute(trx);
      return numAffectedRows === 1n ? 'ok' : 'version';
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return 'duplicado';
      throw error;
    }
  }
}
