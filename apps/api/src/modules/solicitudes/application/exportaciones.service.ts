/** HU-042: exportación del listado en CSV y XLSX. */
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { Conflicto, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { type Celda, csv, xlsx } from '../../../shared/hojas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { CuentasService } from '../../identidad';
import { ConsultasService, type CriteriosSolicitud } from './consultas.service';
import {
  type Exportacion,
  type Fila,
  type Orden,
  RepositorioExportaciones,
  RepositorioSolicitudes,
} from './repositorios';

export const MAXIMO_EXPORTACION = 50_000;
/** Por encima de esto se genera en segundo plano (HU-076 CA3). */
export const MAXIMO_DIRECTO = 5_000;
const RESERVA_SEG = 600;
const MAXIMO_INTENTOS = 3;

export type Formato = Exportacion['formato'];

export const TIPO_ARCHIVO: Record<Formato, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const ENCABEZADOS = [
  'Código',
  'Tipo',
  'Asunto',
  'Estado',
  'Solicitante',
  'Área',
  'Importe',
  'Moneda',
  'Tipo de cambio',
  'Fecha de creación',
  'Fecha de envío',
  'Vencida',
];

export type Pedido = { archivo: Buffer; filas: number } | { exportacionId: string; filas: number };

@Injectable()
export class ExportacionesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly registro: Registro,
    private readonly repositorio: RepositorioExportaciones,
    private readonly solicitudes: RepositorioSolicitudes,
    private readonly consultas: ConsultasService,
    private readonly accesos: AccesosService,
    private readonly cuentas: CuentasService,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
  ) {}

  pedir(
    acceso: ContextoAcceso,
    formato: Formato,
    criterios: CriteriosSolicitud,
    orden: Orden,
    origen: OrigenPeticion,
  ): Promise<Pedido> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const filtro = await this.consultas.filtro(trx, acceso, criterios, 'exportar');
      const filas = await this.solicitudes.contar(trx, filtro);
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
          accion: 'solicitud.exportacion',
          entidad: 'solicitud',
          entidadId: null,
          resultado: 'exito',
          detalle: { formato, filas, filtro: JSON.stringify(criterios) },
        },
        origen,
      );
      if (filas <= MAXIMO_DIRECTO) {
        return { archivo: await this.generar(trx, acceso, formato, criterios, orden), filas };
      }
      const exportacionId = randomUUID();
      await this.repositorio.insertar(trx, acceso.empresaId, {
        id: exportacionId,
        usuarioId: acceso.usuarioId,
        formato,
        filtro: { criterios, orden },
        estado: 'Pendiente',
        filas,
        clave: null,
        intentos: 0,
        fechaCreacion: this.reloj.ahora(),
      });
      return { exportacionId, filas };
    });
  }

  /** Solo quien la pidió. */
  estado(acceso: ContextoAcceso, id: string): Promise<Exportacion> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.propia(trx, acceso, id));
  }

  async archivo(
    acceso: ContextoAcceso,
    id: string,
  ): Promise<{ contenido: Readable; formato: Formato }> {
    const exportacion = await this.estado(acceso, id);
    if (exportacion.estado !== 'Lista' || !exportacion.clave) {
      throw new Conflicto('EXPORTACION_NO_LISTA', 'La exportación todavía no está lista.');
    }
    return {
      contenido: await this.almacen.leer(exportacion.clave),
      formato: exportacion.formato,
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

  async resumenCola(): Promise<{ pendientes: number; fallidos: number }> {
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
    const { criterios, orden } = exportacion.filtro as {
      criterios: CriteriosSolicitud;
      orden: Orden;
    };
    try {
      const contenido = await this.db.enEmpresa(empresaId, async (trx) => {
        const acceso = await this.accesoActual(trx, empresaId, exportacion.usuarioId);
        return this.generar(trx, acceso, exportacion.formato, criterios, orden);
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
  ): Promise<ContextoAcceso> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    const efectivos = await this.accesos.efectivos(trx, usuarioId);
    const alcance = efectivos.permisos.get('solicitudes.exportar') ?? null;
    const estado = (await this.cuentas.estados(trx)).get(usuarioId)?.estado;
    if (!alcance || estado !== 'Activo') {
      throw new Error('quien pidió la exportación ya no puede exportar');
    }
    return { usuarioId, empresaId, alcance, efectivos, modulos: empresa?.modulos ?? [] };
  }

  private async generar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    formato: Formato,
    criterios: CriteriosSolicitud,
    orden: Orden,
  ): Promise<Buffer> {
    const filtro = await this.consultas.filtro(trx, acceso, criterios, 'exportar');
    const filas = await this.solicitudes.listar(trx, filtro, orden, MAXIMO_EXPORTACION, 0);
    const nombres = await this.consultas.nombres(trx);
    const fecha = new Intl.DateTimeFormat('sv-SE', {
      timeZone: filtro.zonaHoraria,
      dateStyle: 'short',
      timeStyle: 'short',
    });
    const celdas = (f: Fila): Celda[] => [
      f.codigo,
      f.tipoNombre,
      f.asunto,
      f.estado,
      nombres.persona(f.solicitanteId).nombre,
      nombres.area(f.areaId)?.nombre ?? null,
      f.importe === null ? null : Number(f.importe),
      f.moneda,
      f.tipoCambio === null ? null : Number(f.tipoCambio),
      fecha.format(f.fechaCreacion),
      f.fechaEnvio ? fecha.format(f.fechaEnvio) : null,
      f.vencida ? 'Sí' : 'No',
    ];
    const hoja = [ENCABEZADOS, ...filas.map(celdas)];
    return formato === 'csv' ? csv(hoja) : xlsx(hoja, 'Solicitudes');
  }

  private async propia(trx: Transaccion, acceso: ContextoAcceso, id: string): Promise<Exportacion> {
    const exportacion = await this.repositorio.buscar(trx, id);
    if (!exportacion || exportacion.usuarioId !== acceso.usuarioId) {
      throw new RecursoNoEncontrado('exportacion', id);
    }
    return exportacion;
  }
}
