import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import type { Calendario } from '../domain/calendario';
import type { Modulo } from '../domain/empresa';

type Contador = (trx: Transaccion) => Promise<number>;
type Comprobacion = (trx: Transaccion) => Promise<boolean>;
type Reanudacion = (trx: Transaccion, pausadaDesde: Date, ahora: Date) => Promise<void>;
type CambioDeRespaldo = (trx: Transaccion) => Promise<void>;
type CambioDeCalendario = (
  trx: Transaccion,
  anterior: Calendario,
  nuevo: Calendario,
) => Promise<void>;

/**
 * Lo que la administración de empresas necesita saber de los módulos de negocio. Cada módulo
 * se registra al arrancar; así `empresas` no depende de ellos. Todo corre en la transacción con
 * contexto de la empresa.
 */
@Injectable()
export class ProcesosDeEmpresa {
  private readonly contadores: { modulo: Modulo; contar: Contador }[] = [];
  private readonly importes: Comprobacion[] = [];
  private readonly reanudaciones: Reanudacion[] = [];
  private readonly respaldos: CambioDeRespaldo[] = [];
  private readonly calendarios: CambioDeCalendario[] = [];

  /** Procesos abiertos de un módulo (HU-006 CA3). */
  alContarAbiertos(modulo: Modulo, contar: Contador): void {
    this.contadores.push({ modulo, contar });
  }

  /** Si ya hay operaciones con importes (HU-003 CA5). */
  alComprobarImportes(comprobar: Comprobacion): void {
    this.importes.push(comprobar);
  }

  /** La empresa vuelve a estar Activa: los plazos continúan (HU-004 CA3). */
  alReanudar(reanudar: Reanudacion): void {
    this.reanudaciones.push(reanudar);
  }

  /** Cambió el aprobador de respaldo (HU-013). */
  alCambiarRespaldo(revisar: CambioDeRespaldo): void {
    this.respaldos.push(revisar);
  }

  /** Cambió el calendario laboral: los plazos pendientes se recalculan (HU-078). */
  alCambiarCalendario(recalcular: CambioDeCalendario): void {
    this.calendarios.push(recalcular);
  }

  async calendarioCambiado(
    trx: Transaccion,
    anterior: Calendario,
    nuevo: Calendario,
  ): Promise<void> {
    for (const recalcular of this.calendarios) await recalcular(trx, anterior, nuevo);
  }

  async respaldoCambiado(trx: Transaccion): Promise<void> {
    for (const revisar of this.respaldos) await revisar(trx);
  }

  async abiertos(trx: Transaccion, modulo: Modulo): Promise<number> {
    let total = 0;
    for (const c of this.contadores) {
      if (c.modulo === modulo) total += await c.contar(trx);
    }
    return total;
  }

  async hayImportes(trx: Transaccion): Promise<boolean> {
    for (const comprobar of this.importes) {
      if (await comprobar(trx)) return true;
    }
    return false;
  }

  async reanudar(trx: Transaccion, pausadaDesde: Date, ahora: Date): Promise<void> {
    for (const reanudar of this.reanudaciones) await reanudar(trx, pausadaDesde, ahora);
  }
}
