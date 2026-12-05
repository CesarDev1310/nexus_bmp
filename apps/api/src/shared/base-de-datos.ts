import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect, sql, Transaction } from 'kysely';
import { Pool } from 'pg';
import { esUuid } from './clave-tenant';
import { CONFIGURACION, type Configuracion } from './configuracion';

/** Transacción sin tipar; cada módulo la estrecha a sus propias tablas con `tablas()`. */
export type Transaccion = Transaction<object>;

export function tablas<T>(trx: Transaccion): Transaction<T> {
  return trx as unknown as Transaction<T>;
}

/** Empresa de la transacción, para lo que se ejecuta como reacción dentro de ella. */
export async function empresaDe(trx: Transaccion): Promise<string> {
  const { rows } = await sql<{ id: string }>`select empresa_actual() as id`.execute(trx);
  return rows[0].id;
}

/**
 * Única vía de acceso a la base de datos (HU-005). El contexto de empresa vive solo
 * dentro de la transacción, así una conexión del pool nunca lo hereda.
 */
@Injectable()
export class TenantDb implements OnModuleDestroy {
  private readonly db: Kysely<object>;

  constructor(@Inject(CONFIGURACION) configuracion: Configuracion) {
    const pool = new Pool({ ...configuracion.db, max: 20, connectionTimeoutMillis: 3000 });
    // Si la base se reinicia, las conexiones fallan: sin estos oyentes el proceso terminaría.
    // El pool solo cubre las ociosas; las que están en una transacción necesitan el suyo. La
    // consulta siguiente falla y la petición responde con error.
    pool.on('error', () => {});
    pool.on('connect', (conexion) => conexion.on('error', () => {}));
    this.db = new Kysely<object>({ dialect: new PostgresDialect({ pool }) });
  }

  /** Falla si la base de datos no responde (HU-075 CA4). */
  async comprobar(): Promise<void> {
    await sql`select 1`.execute(this.db);
  }

  /** `empresaId` debe provenir de la sesión, nunca del cliente. */
  enEmpresa<T>(empresaId: string, fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    if (!esUuid(empresaId)) throw new Error('empresaId inválido');
    return this.db.transaction().execute(async (trx) => {
      await sql`select set_config('app.empresa_id', ${empresaId}, true)`.execute(trx);
      return fn(trx);
    });
  }

  /** En la empresa indicada o, con null (identidad de plataforma), sin contexto. */
  enAmbito<T>(empresaId: string | null, fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    return empresaId ? this.enEmpresa(empresaId, fn) : this.sinEmpresa(fn);
  }

  /** Sin contexto: RLS no devuelve filas. Para identidad y datos de plataforma. */
  sinEmpresa<T>(fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(fn);
  }

  /** Lee el registro de empresas. No da acceso a ningún dato operativo. */
  comoPlataforma<T>(fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      await sql`select set_config('app.plataforma', 'on', true)`.execute(trx);
      return fn(trx);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
