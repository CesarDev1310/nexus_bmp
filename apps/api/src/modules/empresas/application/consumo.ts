import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { Conflicto } from '../../../shared/errores';
import type { Modulo } from '../domain/empresa';

/** Un límite nulo no limita. */
export interface Limites {
  plan: string;
  maxUsuarios: number | null;
  maxBytes: number | null;
  modulos: Modulo[];
}

export interface Usuarios {
  activos: number;
  invitados: number;
}

const excedido = (mensaje: string, campo: string | null = null) =>
  new Conflicto('LIMITE_DEL_PLAN', mensaje, campo);

/**
 * Consumo y límites de la empresa en contexto (HU-070 y HU-050). Cada módulo registra lo que sabe
 * medir al arrancar; así `empresas` no depende de ellos.
 */
@Injectable()
export class ConsumoDeEmpresa {
  private limitador?: (trx: Transaccion) => Promise<Limites | null>;
  private contador?: (trx: Transaccion) => Promise<Usuarios>;
  private readonly medidas: ((trx: Transaccion) => Promise<number>)[] = [];

  alObtenerLimites(fn: (trx: Transaccion) => Promise<Limites | null>): void {
    this.limitador = fn;
  }

  alContarUsuarios(fn: (trx: Transaccion) => Promise<Usuarios>): void {
    this.contador = fn;
  }

  alMedirAlmacenamiento(fn: (trx: Transaccion) => Promise<number>): void {
    this.medidas.push(fn);
  }

  /** Sin suscripción con plan del catálogo no hay límites. */
  async limites(trx: Transaccion): Promise<Limites | null> {
    return (await this.limitador?.(trx)) ?? null;
  }

  async usuarios(trx: Transaccion): Promise<Usuarios> {
    return (await this.contador?.(trx)) ?? { activos: 0, invitados: 0 };
  }

  async bytes(trx: Transaccion): Promise<number> {
    let total = 0;
    for (const medir of this.medidas) total += await medir(trx);
    return total;
  }

  /** HU-050 CA3: antes de dar de alta o reactivar a alguien. */
  async exigirUsuario(trx: Transaccion): Promise<void> {
    await this.serializar(trx);
    const maximo = (await this.limites(trx))?.maxUsuarios;
    if (maximo === null || maximo === undefined) return;
    const { activos, invitados } = await this.usuarios(trx);
    if (activos + invitados >= maximo) {
      throw excedido(`El plan admite ${maximo} usuarios. Desactive uno o cambie de plan.`);
    }
  }

  /** `nuevos` son los bytes que aún no se registraron. */
  async exigirEspacio(trx: Transaccion, nuevos: number): Promise<void> {
    await this.serializar(trx);
    const maximo = (await this.limites(trx))?.maxBytes;
    if (maximo === null || maximo === undefined) return;
    if ((await this.bytes(trx)) + nuevos > maximo) {
      throw excedido('No queda espacio de almacenamiento en el plan contratado.', 'archivo');
    }
  }

  /** Solo se revisan los que se habilitan: los que ya estaban no se quitan. */
  async exigirModulos(trx: Transaccion, nuevos: Modulo[]): Promise<void> {
    const limites = await this.limites(trx);
    if (!limites) return;
    const fuera = nuevos.filter((m) => !limites.modulos.includes(m));
    if (fuera.length > 0) {
      throw excedido(`El plan ${limites.plan} no incluye: ${fuera.join(', ')}.`, 'modulos');
    }
  }

  /** Ante altas simultáneas, cada una cuenta después de que confirme la anterior. */
  private async serializar(trx: Transaccion): Promise<void> {
    await sql`select pg_advisory_xact_lock(hashtextextended('limite:' || empresa_actual(), 0))`.execute(
      trx,
    );
  }
}
