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

/**
 * Única vía de acceso a la base de datos (HU-005). El contexto de empresa vive solo
 * dentro de la transacción, así una conexión del pool nunca lo hereda.
 */
@Injectable()
export class TenantDb implements OnModuleDestroy {
  private readonly db: Kysely<object>;

  constructor(@Inject(CONFIGURACION) configuracion: Configuracion) {
    this.db = new Kysely<object>({
      dialect: new PostgresDialect({ pool: new Pool({ ...configuracion.db, max: 20 }) }),
    });
  }

  /** `empresaId` debe provenir de la sesión, nunca del cliente. */
  enEmpresa<T>(empresaId: string, fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    if (!esUuid(empresaId)) throw new Error('empresaId inválido');
    return this.db.transaction().execute(async (trx) => {
      await sql`select set_config('app.empresa_id', ${empresaId}, true)`.execute(trx);
      return fn(trx);
    });
  }

  /** Sin contexto: RLS no devuelve filas. Para identidad y datos de plataforma. */
  sinEmpresa<T>(fn: (trx: Transaccion) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(fn);
  }

  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
