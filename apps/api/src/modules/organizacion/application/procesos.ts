import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';

type AbiertosDeArea = (trx: Transaccion, areaId: string) => Promise<number>;
type CambioDeJefe = (trx: Transaccion, areaId: string, jefeId: string | null) => Promise<void>;
type PendientesDeUsuario = (trx: Transaccion, usuarioId: string) => Promise<string[]>;
type CambioDeUsuario = (trx: Transaccion, usuarioId: string) => Promise<void>;

/**
 * Lo que el organigrama y las bajas necesitan de los módulos de negocio. Cada módulo se
 * registra al arrancar. Todo corre en la transacción de la operación.
 */
@Injectable()
export class ProcesosDeOrganizacion {
  private readonly abiertosArea: AbiertosDeArea[] = [];
  private readonly cambiosJefe: CambioDeJefe[] = [];
  private readonly pendientes: PendientesDeUsuario[] = [];
  private readonly cambiosUsuario: CambioDeUsuario[] = [];

  /** HU-012 CA4. */
  alContarAbiertosDeArea(contar: AbiertosDeArea): void {
    this.abiertosArea.push(contar);
  }

  /** HU-012 CA5. */
  alCambiarJefe(trasladar: CambioDeJefe): void {
    this.cambiosJefe.push(trasladar);
  }

  /** HU-008 CA5: descripciones de lo que quedaría sin responsable. */
  alListarPendientes(listar: PendientesDeUsuario): void {
    this.pendientes.push(listar);
  }

  /** HU-013 CA5: cambió el estado, los roles o el área de un usuario. */
  alCambiarUsuario(revisar: CambioDeUsuario): void {
    this.cambiosUsuario.push(revisar);
  }

  async usuarioCambiado(trx: Transaccion, usuarioId: string): Promise<void> {
    for (const revisar of this.cambiosUsuario) await revisar(trx, usuarioId);
  }

  async abiertosDeArea(trx: Transaccion, areaId: string): Promise<number> {
    let total = 0;
    for (const contar of this.abiertosArea) total += await contar(trx, areaId);
    return total;
  }

  async jefeCambiado(trx: Transaccion, areaId: string, jefeId: string | null): Promise<void> {
    for (const trasladar of this.cambiosJefe) await trasladar(trx, areaId, jefeId);
  }

  async pendientesDe(trx: Transaccion, usuarioId: string): Promise<string[]> {
    const resultado: string[] = [];
    for (const listar of this.pendientes) resultado.push(...(await listar(trx, usuarioId)));
    return resultado;
  }
}
