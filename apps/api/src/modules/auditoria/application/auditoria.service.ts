import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { EventoAuditoria } from '../domain/evento';
import {
  type EventoFechado,
  type FiltroBitacora,
  type Registrado,
  RepositorioAuditoria,
} from './repositorio-auditoria';

@Injectable()
export class AuditoriaService {
  constructor(
    private readonly repositorio: RepositorioAuditoria,
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
  ) {}

  /**
   * Registra dentro de la transacción de la operación: si el evento falla, la operación
   * se revierte (HU-046 CA5).
   */
  async registrar(
    trx: Transaccion,
    empresaId: string | null,
    evento: EventoAuditoria,
    origen: OrigenPeticion,
  ): Promise<void> {
    const fechado = this.fechar(evento, origen);
    if (empresaId) await this.repositorio.insertar(trx, empresaId, fechado);
    else await this.repositorio.insertarPlataforma(trx, fechado);
  }

  /**
   * Transacción propia, para fallos y accesos denegados que no deben perderse con un
   * rollback. Sin empresa conocida va al registro de plataforma.
   */
  async registrarAparte(
    empresaId: string | null,
    evento: EventoAuditoria,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.db.enAmbito(empresaId, (trx) => this.registrar(trx, empresaId, evento, origen));
  }

  consultar(
    trx: Transaccion,
    filtro: FiltroBitacora,
    limite: number,
    desplazamiento: number,
  ): Promise<Registrado[]> {
    return this.repositorio.consultar(trx, filtro, limite, desplazamiento);
  }

  contar(trx: Transaccion, filtro: FiltroBitacora): Promise<number> {
    return this.repositorio.contar(trx, filtro);
  }

  valoresRegistrados(trx: Transaccion): Promise<{ acciones: string[]; entidades: string[] }> {
    return this.repositorio.valoresRegistrados(trx);
  }

  /** HU-073: quita lo que identifica a una persona sin tocar el registro. */
  anonimizar(trx: Transaccion, usuarioId: string): Promise<void> {
    return this.repositorio.anonimizar(trx, usuarioId);
  }

  private fechar(evento: EventoAuditoria, origen: OrigenPeticion): EventoFechado {
    return {
      ...evento,
      entidadId: evento.entidadId?.slice(0, 100) ?? null,
      fecha: this.reloj.ahora(),
      correlacionId: origen.correlacionId,
      ip: origen.ip?.slice(0, 64) ?? null,
    };
  }
}
