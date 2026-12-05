/**
 * Exportación a CSV y XLSX (HU-042, sección 2.2 y HU-076 CA3). Cada módulo registra qué puede
 * exportarse; aquí se aplican los límites, la auditoría y la generación en segundo plano.
 */
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import {
  AccesoDenegado,
  Conflicto,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { type Celda, csv, xlsx } from '../../../shared/hojas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AccesosService, clavePermiso, type ContextoAcceso, type Operacion } from '../../accesos';
import { type Accion, AuditoriaService } from '../../auditoria';
import { type Modulo, RepositorioEmpresas } from '../../empresas';
import { CuentasService } from '../../identidad';
import { MonitorService } from '../../operacion';
import { type Exportacion, RepositorioExportaciones } from './repositorio-exportaciones';

export const MAXIMO_EXPORTACION = 50_000;
/** Por encima de esto se genera en segundo plano (HU-076 CA3). */
export const MAXIMO_DIRECTO = 5_000;
const RESERVA_SEG = 600;
const MAXIMO_INTENTOS = 3;

export type Formato = Exportacion['formato'];
export type Filtro = Record<string, unknown>;

export const TIPO_ARCHIVO: Record<Formato, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export interface Exportable {
  /** Identificador estable; también es el nombre del archivo. */
  origen: string;
  /** Nombre de la hoja en XLSX. */
  hoja: string;
  permiso: { modulo: Modulo; operacion: Operacion };
  accion: Accion;
  entidad: string;
  contar(trx: Transaccion, acceso: ContextoAcceso, filtro: Filtro): Promise<number>;
  /** Con la fila de encabezados primero, aunque no haya datos (HU-042 CA4). */
  filas(trx: Transaccion, acceso: ContextoAcceso, filtro: Filtro): Promise<Celda[][]>;
}

export type Pedido = { archivo: Buffer; filas: number } | { exportacionId: string; filas: number };

@Injectable()
export class ExportacionesService implements OnModuleInit {
  private readonly origenes = new Map<string, Exportable>();

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly registro: Registro,
    private readonly planificador: Planificador,
    private readonly monitor: MonitorService,
    private readonly repositorio: RepositorioExportaciones,
    private readonly accesos: AccesosService,
    private readonly cuentas: CuentasService,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({
      nombre: 'exportaciones',
      ejecutar: () => this.procesarPendientes(),
    });
    this.monitor.registrarCola('exportaciones', () => this.resumenCola());
  }

  registrar(exportable: Exportable): void {
    this.origenes.set(exportable.origen, exportable);
  }

  pedir(
    acceso: ContextoAcceso,
    origen: string,
    formato: Formato,
    filtro: Filtro,
    peticion: OrigenPeticion,
  ): Promise<Pedido> {
    const exportable = this.de(origen);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const filas = await exportable.contar(trx, acceso, filtro);
      if (filas > MAXIMO_EXPORTACION) {
        throw new ErrorValidacion(
          `La exportación admite hasta ${MAXIMO_EXPORTACION} filas y hay ${filas}. ` +
            'Acote el periodo u otro filtro.',
          'filtro',
        );
      }
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: exportable.accion,
          entidad: exportable.entidad,
          entidadId: null,
          resultado: 'exito',
          detalle: { origen, formato, filas, filtro: JSON.stringify(filtro) },
        },
        peticion,
      );
      if (filas <= MAXIMO_DIRECTO) {
        return { archivo: await this.generar(trx, acceso, exportable, formato, filtro), filas };
      }
      const exportacionId = randomUUID();
      await this.repositorio.insertar(trx, acceso.empresaId, {
        id: exportacionId,
        usuarioId: acceso.usuarioId,
        origen,
        formato,
        filtro,
        estado: 'Pendiente',
        filas,
        clave: null,
        intentos: 0,
        fechaCreacion: this.reloj.ahora(),
      });
      return { exportacionId, filas };
    });
  }

  /** Solo quien la pidió, mientras conserve el permiso de exportar. */
  estado(acceso: ContextoAcceso, id: string): Promise<Exportacion> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const exportacion = await this.repositorio.buscar(trx, id);
      if (!exportacion || exportacion.usuarioId !== acceso.usuarioId) {
        throw new RecursoNoEncontrado('exportacion', id);
      }
      const { modulo, operacion } = this.de(exportacion.origen).permiso;
      if (
        !acceso.modulos.includes(modulo) ||
        !acceso.efectivos.permisos.has(clavePermiso(modulo, operacion))
      ) {
        throw new AccesoDenegado(modulo);
      }
      return exportacion;
    });
  }

  async archivo(
    acceso: ContextoAcceso,
    id: string,
  ): Promise<{ contenido: Readable; formato: Formato; nombre: string }> {
    const exportacion = await this.estado(acceso, id);
    if (exportacion.estado !== 'Lista' || !exportacion.clave) {
      throw new Conflicto('EXPORTACION_NO_LISTA', 'La exportación todavía no está lista.');
    }
    return {
      contenido: await this.almacen.leer(exportacion.clave),
      formato: exportacion.formato,
      nombre: `${exportacion.origen}.${exportacion.formato}`,
    };
  }

  async procesarPendientes(): Promise<void> {
    for (const { id } of await this.db.comoPlataforma((trx) => this.empresas.ids(trx))) {
      const ahora = this.reloj.ahora();
      const reserva = new Date(ahora.getTime() + RESERVA_SEG * 1000);
      const pendiente = await this.db.enEmpresa(id, (trx) =>
        this.repositorio.reclamar(trx, ahora, reserva),
      );
      if (pendiente) await this.procesar(id, pendiente);
    }
  }

  private async resumenCola(): Promise<{ pendientes: number; fallidos: number }> {
    const total = { pendientes: 0, fallidos: 0 };
    for (const { id } of await this.db.comoPlataforma((trx) => this.empresas.ids(trx))) {
      const parcial = await this.db.enEmpresa(id, (trx) => this.repositorio.resumenCola(trx));
      total.pendientes += parcial.pendientes;
      total.fallidos += parcial.fallidos;
    }
    return total;
  }

  private async procesar(empresaId: string, exportacion: Exportacion): Promise<void> {
    const clave = claveTenant(empresaId, 'exportaciones', exportacion.id);
    try {
      const exportable = this.de(exportacion.origen);
      const contenido = await this.db.enEmpresa(empresaId, async (trx) => {
        const acceso = await this.accesoActual(trx, empresaId, exportacion.usuarioId, exportable);
        return this.generar(trx, acceso, exportable, exportacion.formato, exportacion.filtro);
      });
      await this.almacen.guardar(clave, contenido, TIPO_ARCHIVO[exportacion.formato]);
      await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.actualizar(trx, exportacion.id, { estado: 'Lista', clave }),
      );
    } catch (error) {
      const intentos = exportacion.intentos + 1;
      await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.actualizar(trx, exportacion.id, {
          intentos,
          estado: intentos >= MAXIMO_INTENTOS ? 'Fallida' : 'Pendiente',
        }),
      );
      this.registro.escribir('error', 'No se pudo generar una exportación', {
        exportacionId: exportacion.id,
        intentos,
        tipo: (error as Error).name,
      });
    }
  }

  /** Los permisos que rigen al generar, no los del momento de pedirla. */
  private async accesoActual(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    { permiso: { modulo, operacion } }: Exportable,
  ): Promise<ContextoAcceso> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    const efectivos = await this.accesos.efectivos(trx, usuarioId);
    const alcance = efectivos.permisos.get(clavePermiso(modulo, operacion)) ?? null;
    const estado = (await this.cuentas.estados(trx)).get(usuarioId)?.estado;
    if (!alcance || estado !== 'Activo' || !empresa?.modulos.includes(modulo)) {
      throw new Error('quien pidió la exportación ya no puede exportar');
    }
    return { usuarioId, empresaId, alcance, efectivos, modulos: empresa.modulos };
  }

  private async generar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    exportable: Exportable,
    formato: Formato,
    filtro: Filtro,
  ): Promise<Buffer> {
    const tabla = await exportable.filas(trx, acceso, filtro);
    return formato === 'csv' ? csv(tabla) : xlsx(tabla, exportable.hoja);
  }

  private de(origen: string): Exportable {
    const exportable = this.origenes.get(origen);
    if (!exportable) throw new Error(`Origen de exportación desconocido: ${origen}`);
    return exportable;
  }
}
