import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import {
  type CambioSuperadmin,
  type Cuenta,
  type CuentaDetallada,
  type DatosPersona,
  type EstadoAcceso,
  type Factor,
  type Instalacion,
  type Perfil,
  type ReferenciaSesion,
  RepositorioIdentidad,
  type Rotacion,
  type SesionValidada,
  type Superadministrador,
  type TipoToken,
  type Titular,
} from '../application/puertos';
import { type EstadoCuenta, POLITICA } from '../domain/politica';

interface TablasIdentidad {
  usuario: { id: string; nombres: string; apellidos: string };
}

interface FilaSesion {
  sesion_id: string;
  usuario_id: string;
  empresa_id: string | null;
}

interface FilaCuenta {
  usuario_id: string;
  empresa_id: string | null;
  password_hash: string | null;
  estado: EstadoCuenta;
  bloqueado_hasta: Date | null;
  mfa_activo: boolean;
}

interface FilaTitular {
  usuario_id: string;
  empresa_id: string | null;
}

function referencia(fila: FilaSesion): ReferenciaSesion {
  return { sesionId: fila.sesion_id, usuarioId: fila.usuario_id, empresaId: fila.empresa_id };
}

function cuenta(fila: FilaCuenta): Cuenta {
  return {
    usuarioId: fila.usuario_id,
    empresaId: fila.empresa_id,
    passwordHash: fila.password_hash,
    estado: fila.estado,
    bloqueadoHasta: fila.bloqueado_hasta,
    mfaActivo: fila.mfa_activo,
  };
}

function titular(fila: FilaTitular | undefined): Titular | null {
  return fila ? { usuarioId: fila.usuario_id, empresaId: fila.empresa_id } : null;
}

/** Las tablas de identidad solo se tocan mediante las funciones de `identidad`. */
@Injectable()
export class RepositorioIdentidadKysely extends RepositorioIdentidad {
  async buscarCuenta(trx: Transaccion, correo: string): Promise<Cuenta | null> {
    const { rows } = await sql<FilaCuenta>`
      select * from identidad.buscar_cuenta(${correo})`.execute(trx);
    return rows[0] ? cuenta(rows[0]) : null;
  }

  async cuentaPorId(trx: Transaccion, usuarioId: string): Promise<CuentaDetallada | null> {
    const { rows } = await sql<
      FilaCuenta & {
        mfa_obligatorio: boolean;
        correo: string;
        nombres: string | null;
        apellidos: string | null;
      }
    >`select * from identidad.cuenta_por_id(${usuarioId})`.execute(trx);
    const fila = rows[0];
    return fila
      ? {
          ...cuenta(fila),
          mfaObligatorio: fila.mfa_obligatorio,
          correo: fila.correo,
          nombres: fila.nombres,
          apellidos: fila.apellidos,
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
    const { rows } = await sql<
      FilaSesion & { ultima_actividad: Date; expira_en: Date; mfa_pendiente: boolean }
    >`
      select * from identidad.validar_acceso(
        ${acceso}, ${ahora}, ${esActividad}, ${POLITICA.inactividadSeg}
      )`.execute(trx);
    const fila = rows[0];
    return fila
      ? {
          ...referencia(fila),
          ultimaActividad: fila.ultima_actividad,
          expiraEn: fila.expira_en,
          mfaPendiente: fila.mfa_pendiente,
        }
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

  async revocarSesiones(
    trx: Transaccion,
    usuarioId: string,
    ahora: Date,
    motivo: string,
    excepto?: string,
  ): Promise<void> {
    await sql`
      select identidad.revocar_sesiones(${usuarioId}, ${ahora}, ${motivo}, ${excepto ?? null})
    `.execute(trx);
  }

  async revocarSesionesEmpresa(trx: Transaccion, ahora: Date, motivo: string): Promise<void> {
    await sql`select identidad.revocar_sesiones_empresa(${ahora}, ${motivo})`.execute(trx);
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
      .executeTakeFirst();
    if (usuario) return usuario;
    const propia = await this.cuentaPorId(trx, usuarioId);
    if (!propia?.nombres || !propia.apellidos) throw new Error('Usuario sin perfil');
    return {
      id: usuarioId,
      nombres: propia.nombres,
      apellidos: propia.apellidos,
      correo: propia.correo,
    };
  }

  async emitirToken(
    trx: Transaccion,
    usuarioId: string,
    tipo: TipoToken,
    hash: Buffer,
    ahora: Date,
    duracionSeg: number,
  ): Promise<void> {
    await sql`
      select identidad.emitir_token(${usuarioId}, ${tipo}, ${hash}, ${ahora}, ${duracionSeg})
    `.execute(trx);
  }

  async verToken(
    trx: Transaccion,
    hash: Buffer,
    tipo: TipoToken,
    ahora: Date,
  ): Promise<Titular | null> {
    const { rows } = await sql<FilaTitular>`
      select * from identidad.ver_token(${hash}, ${tipo}, ${ahora})`.execute(trx);
    return titular(rows[0]);
  }

  async consumirToken(
    trx: Transaccion,
    hash: Buffer,
    tipo: TipoToken,
    ahora: Date,
  ): Promise<Titular | null> {
    const { rows } = await sql<FilaTitular>`
      select * from identidad.consumir_token(${hash}, ${tipo}, ${ahora})`.execute(trx);
    return titular(rows[0]);
  }

  async establecerPassword(trx: Transaccion, usuarioId: string, hash: string): Promise<void> {
    await sql`select identidad.establecer_password(${usuarioId}, ${hash})`.execute(trx);
  }

  async activarCuenta(trx: Transaccion, usuarioId: string, hash: string): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.activar_cuenta(${usuarioId}, ${hash}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async factor(trx: Transaccion, usuarioId: string): Promise<Factor | null> {
    const { rows } = await sql<{ secreto_cifrado: Buffer; activo: boolean }>`
      select * from identidad.factor_de(${usuarioId})`.execute(trx);
    return rows[0] ? { secretoCifrado: rows[0].secreto_cifrado, activo: rows[0].activo } : null;
  }

  async prepararFactor(
    trx: Transaccion,
    usuarioId: string,
    secretoCifrado: Buffer,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.preparar_factor(${usuarioId}, ${secretoCifrado}, ${ahora}) as ok
    `.execute(trx);
    return rows[0].ok;
  }

  async activarFactor(
    trx: Transaccion,
    usuarioId: string,
    paso: number,
    ahora: Date,
    codigos: Buffer[],
  ): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.activar_factor(${usuarioId}, ${paso}, ${ahora}, ${codigos}::bytea[]) as ok
    `.execute(trx);
    return rows[0].ok;
  }

  async usarPaso(trx: Transaccion, usuarioId: string, paso: number): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.usar_paso(${usuarioId}, ${paso}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async usarCodigo(
    trx: Transaccion,
    usuarioId: string,
    hash: Buffer,
    ahora: Date,
  ): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.usar_codigo(${usuarioId}, ${hash}, ${ahora}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async eliminarFactor(trx: Transaccion, usuarioId: string): Promise<void> {
    await sql`select identidad.eliminar_factor(${usuarioId})`.execute(trx);
  }

  async crearCuentaInvitada(trx: Transaccion, usuarioId: string, correo: string): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.crear_cuenta_invitada(${usuarioId}, ${correo}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async cuentasEmpresa(trx: Transaccion): Promise<EstadoAcceso[]> {
    const { rows } = await sql<{
      usuario_id: string;
      correo: string;
      estado: EstadoCuenta;
      bloqueado_hasta: Date | null;
      mfa_activo: boolean;
      mfa_obligatorio: boolean;
      tiene_password: boolean;
    }>`select * from identidad.cuentas_empresa()`.execute(trx);
    return rows.map((fila) => ({
      usuarioId: fila.usuario_id,
      correo: fila.correo,
      estado: fila.estado,
      bloqueadoHasta: fila.bloqueado_hasta,
      mfaActivo: fila.mfa_activo,
      mfaObligatorio: fila.mfa_obligatorio,
      tienePassword: fila.tiene_password,
    }));
  }

  async anonimizar(trx: Transaccion, usuarioId: string): Promise<void> {
    await sql`select identidad.anonimizar_cuenta(${usuarioId})`.execute(trx);
  }

  async cambiarEstado(trx: Transaccion, usuarioId: string, estado: EstadoCuenta): Promise<boolean> {
    const { rows } = await sql<{ ok: boolean }>`
      select identidad.cambiar_estado(${usuarioId}, ${estado}) as ok`.execute(trx);
    return rows[0].ok;
  }

  async cambiarMfaObligatorio(trx: Transaccion, usuarioId: string, valor: boolean): Promise<void> {
    await sql`select identidad.cambiar_mfa_obligatorio(${usuarioId}, ${valor})`.execute(trx);
  }

  async instalarSuperadmin(trx: Transaccion, datos: DatosPersona): Promise<Instalacion> {
    const { rows } = await sql<{
      resultado: Instalacion['resultado'];
      usuario_id: string | null;
    }>`
      select * from identidad.instalar_superadmin(
        ${datos.correo}, ${datos.nombres}, ${datos.apellidos})`.execute(trx);
    return { resultado: rows[0].resultado, usuarioId: rows[0].usuario_id } as Instalacion;
  }

  async crearSuperadmin(trx: Transaccion, datos: DatosPersona): Promise<string | null> {
    const { rows } = await sql<{ id: string | null }>`
      select identidad.crear_superadmin(
        ${datos.correo}, ${datos.nombres}, ${datos.apellidos}) as id`.execute(trx);
    return rows[0].id;
  }

  async listarSuperadmins(trx: Transaccion): Promise<Superadministrador[]> {
    const { rows } = await sql<{
      usuario_id: string;
      correo: string;
      nombres: string;
      apellidos: string;
      estado: EstadoCuenta;
      mfa_activo: boolean;
    }>`select * from identidad.listar_superadmins()`.execute(trx);
    return rows.map((fila) => ({
      id: fila.usuario_id,
      correo: fila.correo,
      nombres: fila.nombres,
      apellidos: fila.apellidos,
      estado: fila.estado,
      mfaActivo: fila.mfa_activo,
    }));
  }

  async estadoSuperadmin(
    trx: Transaccion,
    usuarioId: string,
    estado: EstadoCuenta,
    ahora: Date,
  ): Promise<CambioSuperadmin> {
    const { rows } = await sql<{ r: CambioSuperadmin }>`
      select identidad.estado_superadmin(${usuarioId}, ${estado}, ${ahora}) as r`.execute(trx);
    return rows[0].r;
  }

  async registrarRecuperacion(
    trx: Transaccion,
    datos: { usuarioId: string; operaciones: string; seguridad: string; motivo: string },
    ahora: Date,
  ): Promise<string> {
    const { rows } = await sql<{ id: string }>`
      select identidad.registrar_recuperacion(
        ${datos.usuarioId}, ${datos.operaciones}, ${datos.seguridad}, ${datos.motivo}, ${ahora}
      ) as id`.execute(trx);
    return rows[0].id;
  }
}
