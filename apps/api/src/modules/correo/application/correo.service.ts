import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { RepositorioEmpresas } from '../../empresas';
import { esperaTras } from '../domain/reintentos';
import {
  type CorreoNuevo,
  type CorreoPendiente,
  type Envio,
  type EstadoEnvio,
  ProveedorCorreo,
  RepositorioCorreo,
  type ResumenCola,
} from './puertos';

const LOTE = 20;
const RESERVA_SEG = 120;
const PAUSA_SUSPENDIDA_SEG = 300;

/** Otra vía de salida para algunos mensajes. Falso si no le corresponde o no pudo. */
export type RutaDeCorreo = (correo: CorreoPendiente) => Promise<boolean>;

@Injectable()
export class CorreoService implements OnModuleInit {
  private readonly rutas: RutaDeCorreo[] = [];

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioCorreo,
    private readonly proveedor: ProveedorCorreo,
    private readonly empresas: RepositorioEmpresas,
    private readonly registro: Registro,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'correo', ejecutar: () => this.procesarPendientes() });
  }

  /** HU-049: una empresa puede enviar sus avisos desde su propia cuenta. */
  registrarRuta(ruta: RutaDeCorreo): void {
    this.rutas.push(ruta);
  }

  /**
   * Guarda el correo en la transacción de la operación que lo origina; se envía después, así un
   * fallo del proveedor no revierte nada (HU-079 CA2).
   */
  encolar(trx: Transaccion, correo: CorreoNuevo): Promise<void> {
    return this.repositorio.encolar(trx, correo, this.reloj.ahora());
  }

  encolarAparte(correo: CorreoNuevo): Promise<void> {
    return this.db.sinEmpresa((trx) => this.encolar(trx, correo));
  }

  anonimizar(trx: Transaccion, destinatario: string): Promise<void> {
    return this.repositorio.anonimizar(trx, destinatario);
  }

  /** HU-065 CA2: los envíos de una empresa, del más reciente al más antiguo. */
  envios(
    trx: Transaccion,
    empresaId: string,
    estado: EstadoEnvio | undefined,
    limite: number,
    desde: number,
  ): Promise<{ elementos: Envio[]; total: number }> {
    return this.repositorio.envios(trx, empresaId, estado, limite, desde);
  }

  resumen(): Promise<ResumenCola> {
    return this.db.sinEmpresa((trx) => this.repositorio.resumen(trx));
  }

  async procesarPendientes(): Promise<void> {
    const ahora = this.reloj.ahora();
    const pendientes = await this.db.sinEmpresa((trx) =>
      this.repositorio.reclamar(trx, ahora, this.sumar(ahora, RESERVA_SEG), LOTE),
    );
    for (const correo of pendientes) await this.procesar(correo);
  }

  private async procesar(correo: CorreoPendiente): Promise<void> {
    if (correo.operativo && correo.empresaId && !(await this.empresaActiva(correo.empresaId))) {
      await this.db.sinEmpresa((trx) =>
        this.repositorio.posponer(
          trx,
          correo.id,
          this.sumar(this.reloj.ahora(), PAUSA_SUSPENDIDA_SEG),
        ),
      );
      return;
    }

    try {
      if (!(await this.porOtraRuta(correo))) await this.proveedor.enviar(correo);
    } catch (error) {
      const intentos = correo.intentos + 1;
      const espera = esperaTras(intentos);
      const proximo = espera === null ? null : this.sumar(this.reloj.ahora(), espera);
      // Solo el tipo: el mensaje del proveedor puede llevar la dirección del destinatario.
      const tipo = (error as { code?: string }).code ?? (error as Error).name;
      await this.db.sinEmpresa((trx) =>
        this.repositorio.marcarFallo(trx, correo.id, intentos, proximo, tipo),
      );
      this.registro.escribir(proximo ? 'aviso' : 'error', 'No se pudo enviar un correo', {
        correoId: correo.id,
        intentos,
        definitivo: proximo === null,
        tipo,
      });
      return;
    }
    await this.db.sinEmpresa((trx) =>
      this.repositorio.marcarEnviado(trx, correo.id, this.reloj.ahora()),
    );
  }

  private async porOtraRuta(correo: CorreoPendiente): Promise<boolean> {
    for (const ruta of this.rutas) {
      if (await ruta(correo)) return true;
    }
    return false;
  }

  private async empresaActiva(empresaId: string): Promise<boolean> {
    const empresa = await this.db.enEmpresa(empresaId, (trx) =>
      this.empresas.buscar(trx, empresaId),
    );
    return empresa?.estado === 'Activa';
  }

  private sumar(fecha: Date, segundos: number): Date {
    return new Date(fecha.getTime() + segundos * 1000);
  }
}
