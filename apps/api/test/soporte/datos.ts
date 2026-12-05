import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import type { Client, QueryResultRow } from 'pg';
import { type ClaveRol, ROLES_PREDEFINIDOS } from '../../src/modules/accesos';
import type { EstadoEmpresa } from '../../src/modules/empresas';
import { cifrarSecreto } from '../../src/modules/identidad/application/tokens';
import { nuevoSecreto } from '../../src/modules/identidad/domain/totp';
import { clientePg } from './pg';

export const CLAVE = 'Clave-Prueba-2026!';

export interface UsuarioPrueba {
  id: string;
  empresaId: string;
  correo: string;
}

/** Datos de prueba creados con el rol dueño; RLS también le exige contexto. */
export class Datos {
  private constructor(
    private readonly db: Client,
    private readonly hash: string,
  ) {}

  static async abrir(): Promise<Datos> {
    const datos = new Datos(await clientePg('nexus_migrator'), await argon2.hash(CLAVE));
    await datos.retirarAnteriores();
    return datos;
  }

  /**
   * Suspende las empresas que dejaron archivos de prueba anteriores. Los trabajos en segundo
   * plano recorren todas las activas: sin esto, cada archivo tardaría más que el anterior.
   */
  private async retirarAnteriores(): Promise<void> {
    await this.db.query('BEGIN');
    await this.db.query(`SELECT set_config('app.plataforma', 'on', true)`);
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM empresa WHERE estado = 'Activa'`,
    );
    await this.db.query('COMMIT');
    for (const { id } of rows) {
      await this.enEmpresa(id, `UPDATE empresa SET estado = 'Suspendida' WHERE id = $1`, [id]);
    }
  }

  cerrar(): Promise<void> {
    return this.db.end();
  }

  async enEmpresa<T extends QueryResultRow>(
    empresaId: string,
    consulta: string,
    valores: unknown[] = [],
  ): Promise<T[]> {
    await this.db.query('BEGIN');
    try {
      await this.db.query(`SELECT set_config('app.empresa_id', $1, true)`, [empresaId]);
      const { rows } = await this.db.query<T>(consulta, valores);
      await this.db.query('COMMIT');
      return rows;
    } catch (error) {
      await this.db.query('ROLLBACK');
      throw error;
    }
  }

  async sinEmpresa<T extends QueryResultRow>(
    consulta: string,
    valores: unknown[] = [],
  ): Promise<T[]> {
    return (await this.db.query<T>(consulta, valores)).rows;
  }

  async empresa(estado: EstadoEmpresa = 'Activa'): Promise<string> {
    const id = randomUUID();
    await this.enEmpresa(
      id,
      `INSERT INTO empresa (id, razon_social, nombre_comercial, identificador_tributario,
                            pais, moneda, zona_horaria, estado)
       VALUES ($1, 'Empresa de prueba', 'Empresa de prueba', $2, 'PE', 'PEN', 'America/Lima', $3)`,
      [id, id.slice(0, 18), estado],
    );
    for (const rol of ROLES_PREDEFINIDOS) {
      await this.enEmpresa(
        id,
        `INSERT INTO rol (empresa_id, nombre, clave, permisos, especiales)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [id, rol.nombre, rol.clave, JSON.stringify(rol.permisos), rol.especiales],
      );
    }
    return id;
  }

  async asignarRol(usuario: UsuarioPrueba, ...claves: ClaveRol[]): Promise<void> {
    await this.enEmpresa(
      usuario.empresaId,
      `INSERT INTO usuario_rol (empresa_id, usuario_id, rol_id)
       SELECT $1, $2, r.id FROM rol r WHERE r.clave = ANY($3)
       ON CONFLICT DO NOTHING`,
      [usuario.empresaId, usuario.id, claves],
    );
  }

  async rolId(empresaId: string, clave: ClaveRol): Promise<string> {
    const [{ id }] = await this.enEmpresa<{ id: string }>(
      empresaId,
      'SELECT id FROM rol WHERE clave = $1',
      [clave],
    );
    return id;
  }

  async usuario(empresaId: string, estado = 'Activo'): Promise<UsuarioPrueba> {
    const correo = `u.${randomUUID().slice(0, 18)}@andina.test`;
    const [{ id }] = await this.enEmpresa<{ id: string }>(
      empresaId,
      `INSERT INTO usuario (empresa_id, nombres, apellidos) VALUES ($1, 'Ana', 'Pérez')
       RETURNING id`,
      [empresaId],
    );
    await this.sinEmpresa(
      `INSERT INTO identidad.cuenta (usuario_id, empresa_id, correo, password_hash, estado)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, empresaId, correo, this.hash, estado],
    );
    return { id, empresaId, correo };
  }

  /** Deja el segundo factor ya activo y devuelve su secreto. */
  async conMfa(usuarioId: string): Promise<Buffer> {
    const secreto = nuevoSecreto();
    const clave = Buffer.from(process.env.APP_ENCRYPTION_KEY ?? '', 'hex');
    await this.sinEmpresa(
      `INSERT INTO identidad.factor_mfa (usuario_id, secreto_cifrado, creado_en, activado_en)
       VALUES ($1, $2, now(), now())`,
      [usuarioId, cifrarSecreto(secreto, clave)],
    );
    return secreto;
  }

  async exigirMfa(usuarioId: string): Promise<void> {
    await this.sinEmpresa(
      'UPDATE identidad.cuenta SET mfa_obligatorio = true WHERE usuario_id = $1',
      [usuarioId],
    );
  }

  /** Superadministrador activo con su segundo factor. */
  async superadmin(): Promise<{ id: string; correo: string; secreto: Buffer }> {
    const correo = `s.${randomUUID().slice(0, 18)}@nexus.test`;
    const [{ id }] = await this.sinEmpresa<{ id: string }>(
      `INSERT INTO identidad.cuenta (correo, password_hash, estado, nombres, apellidos,
                                     mfa_obligatorio)
       VALUES ($1, $2, 'Activo', 'Sara', 'Plataforma', true) RETURNING usuario_id AS id`,
      [correo, this.hash],
    );
    return { id, correo, secreto: await this.conMfa(id) };
  }

  /** Deja la plataforma sin Superadministradores. */
  async sinSuperadmins(): Promise<void> {
    const plataforma = '(SELECT usuario_id FROM identidad.cuenta WHERE empresa_id IS NULL)';
    for (const tabla of ['sesion', 'recuperacion_plataforma']) {
      await this.sinEmpresa(`DELETE FROM identidad.${tabla} WHERE usuario_id IN ${plataforma}`);
    }
    await this.sinEmpresa('DELETE FROM identidad.cuenta WHERE empresa_id IS NULL');
  }

  async recurso(empresaId: string, nombre: string): Promise<string> {
    const [{ id }] = await this.enEmpresa<{ id: string }>(
      empresaId,
      'INSERT INTO recurso_prueba (empresa_id, nombre) VALUES ($1, $2) RETURNING id',
      [empresaId, nombre],
    );
    return id;
  }

  eventos(empresaId: string, usuarioId?: string) {
    return this.enEmpresa<Record<string, unknown>>(
      empresaId,
      `SELECT e.*, c.ip FROM auditoria_evento e
       JOIN auditoria_contexto c ON c.id = e.contexto_id
       WHERE $1::uuid IS NULL OR e.usuario_id = $1
       ORDER BY e.fecha`,
      [usuarioId ?? null],
    );
  }
}
