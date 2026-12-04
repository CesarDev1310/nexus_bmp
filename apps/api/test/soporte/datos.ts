import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import type { Client, QueryResultRow } from 'pg';
import type { EstadoEmpresa } from '../../src/modules/empresas';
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
    return new Datos(await clientePg('nexus_migrator'), await argon2.hash(CLAVE));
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
    return id;
  }

  async usuario(empresaId: string, estado = 'Activo'): Promise<UsuarioPrueba> {
    const correo = `u.${randomUUID().slice(0, 12)}@andina.test`;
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
