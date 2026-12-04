import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import {
  type Cuenta,
  type Perfil,
  type ReferenciaSesion,
  RepositorioIdentidad,
  type Rotacion,
  type SesionValidada,
} from '../application/puertos';
import { type EstadoCuenta, POLITICA } from '../domain/politica';

interface TablasIdentidad {
  usuario: { id: string; nombres: string; apellidos: string };
}

interface FilaSesion {
  sesion_id: string;
  usuario_id: string;
  empresa_id: string;
}

function referencia(fila: FilaSesion): ReferenciaSesion {
  return { sesionId: fila.sesion_id, usuarioId: fila.usuario_id, empresaId: fila.empresa_id };
}

/** Las tablas de identidad solo se tocan mediante las funciones de `identidad`. */
@Injectable()
export class RepositorioIdentidadKysely extends RepositorioIdentidad {
  async buscarCuenta(trx: Transaccion, correo: string): Promise<Cuenta | null> {
    const { rows } = await sql<{
      usuario_id: string;
      empresa_id: string;
      password_hash: string | null;
      estado: EstadoCuenta;
      bloqueado_hasta: Date | null;
    }>`select * from identidad.buscar_cuenta(${correo})`.execute(trx);
    const fila = rows[0];
    return fila
      ? {
          usuarioId: fila.usuario_id,
          empresaId: fila.empresa_id,
          passwordHash: fila.password_hash,
          estado: fila.estado,
          bloqueadoHasta: fila.bloqueado_hasta,
        }
      : null;
  }

  async registrarFallo(trx: Transaccion, usuarioId: string, ahora: Date): Promise<boolean> {
    const { rows } = await sql<{ bloqueada: boolean }>`
      select identidad.registrar_fallo(
        ${usuarioId}, ${ahora}, ${POLITICA.intentosMaximos}, ${POLITICA.bloqueoSeg}
      ) as bloqueada`.execute(trx);
    return rows[0].bloqueada;
  }

  async registrarExito(trx: Transaccion, usuarioId: string, ahora: Date): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.registrar_exito(${usuarioId}, ${ahora}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async crearSesion(
    trx: Transaccion,
    datos: { sesionId: string; usuarioId: string; ahora: Date; acceso: Buffer; refresco: Buffer },
  ): Promise<void> {
    await sql`
      select identidad.crear_sesion(
        ${datos.sesionId}, ${datos.usuarioId}, ${datos.ahora}, ${POLITICA.duracionMaximaSeg},
        ${datos.acceso}, ${POLITICA.accesoSeg}, ${datos.refresco}
      )`.execute(trx);
  }

  async validarAcceso(
    trx: Transaccion,
    acceso: Buffer,
    ahora: Date,
    esActividad: boolean,
  ): Promise<SesionValidada | null> {
    const { rows } = await sql<FilaSesion & { ultima_actividad: Date; expira_en: Date }>`
      select * from identidad.validar_acceso(
        ${acceso}, ${ahora}, ${esActividad}, ${POLITICA.inactividadSeg}
      )`.execute(trx);
    const fila = rows[0];
    return fila
      ? { ...referencia(fila), ultimaActividad: fila.ultima_actividad, expiraEn: fila.expira_en }
      : null;
  }

  async rotarRefresco(
    trx: Transaccion,
    refresco: Buffer,
    ahora: Date,
    nuevoAcceso: Buffer,
    nuevoRefresco: Buffer,
  ): Promise<Rotacion> {
    const { rows } = await sql<FilaSesion & { resultado: Rotacion['resultado'] }>`
      select * from identidad.rotar_refresco(
        ${refresco}, ${ahora}, ${POLITICA.graciaRefrescoSeg}, ${POLITICA.inactividadSeg},
        ${nuevoAcceso}, ${POLITICA.accesoSeg}, ${nuevoRefresco}
      )`.execute(trx);
    const fila = rows[0];
    return fila.resultado === 'invalido'
      ? { resultado: 'invalido' }
      : { resultado: fila.resultado, ...referencia(fila) };
  }

  async cerrarSesion(
    trx: Transaccion,
    acceso: Buffer | null,
    refresco: Buffer | null,
    ahora: Date,
  ): Promise<ReferenciaSesion | null> {
    const { rows } = await sql<FilaSesion>`
      select * from identidad.cerrar_sesion(${acceso}, ${refresco}, ${ahora})`.execute(trx);
    return rows[0] ? referencia(rows[0]) : null;
  }

  async consumirCupo(
    trx: Transaccion,
    clave: string,
    ahora: Date,
    limite: number,
  ): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.consumir_cupo(
        ${clave}, ${ahora}, ${POLITICA.ventanaSeg}, ${limite}
      ) as ok`.execute(trx);
    return rows[0].ok;
  }

  async perfil(trx: Transaccion, usuarioId: string): Promise<Perfil> {
    const usuario = await tablas<TablasIdentidad>(trx)
      .selectFrom('usuario')
      .select(['id', 'nombres', 'apellidos', sql<string>`identidad.correo_de(id)`.as('correo')])
      .where('id', '=', usuarioId)
      .executeTakeFirstOrThrow();
    return usuario;
  }
}
