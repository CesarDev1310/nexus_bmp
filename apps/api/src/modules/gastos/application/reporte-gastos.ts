/** HU-083: el listado de gastos como origen de exportación. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import type { Celda } from '../../../shared/hojas';
import type { ContextoAcceso } from '../../accesos';
import {
  type Exportable,
  ExportacionesService,
  type Filtro,
  MAXIMO_EXPORTACION,
} from '../../exportaciones';
import { GastosService, type VistaGasto } from './gastos.service';
import { type FiltroGastos, RepositorioGastos } from './repositorios';

const ENCABEZADOS = [
  'Código',
  'Fecha',
  'Asunto',
  'Proveedor',
  'N° de comprobante',
  'Categoría',
  'Tipo',
  'Centro de costo',
  'Área',
  'Responsable',
  'Estado',
  'Moneda',
  'Importe',
  'Tipo de cambio',
  'Importe en moneda base',
];

const numero = (valor: string | null): number | null => (valor === null ? null : Number(valor));

const celdas = (g: VistaGasto): Celda[] => [
  g.codigo,
  g.fecha,
  g.asunto,
  g.proveedor,
  g.numeroComprobante,
  g.categoria?.nombre ?? null,
  g.tipo,
  g.centroCosto?.nombre ?? null,
  g.area?.nombre ?? null,
  g.responsable.nombre,
  g.estado,
  g.moneda,
  numero(g.importe),
  numero(g.tipoCambio),
  numero(g.importeBase),
];

interface Pedido extends Filtro {
  criterios: FiltroGastos;
}

@Injectable()
export class ReporteGastos implements Exportable, OnModuleInit {
  readonly origen = 'gastos';
  readonly hoja = 'Gastos';
  readonly permiso = { modulo: 'gastos', operacion: 'exportar' } as const;
  readonly accion = 'gasto.exportacion';
  readonly entidad = 'gasto';

  constructor(
    private readonly exportaciones: ExportacionesService,
    private readonly repositorio: RepositorioGastos,
    private readonly gastos: GastosService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<number> {
    const visibilidad = await this.gastos.visibilidad(trx, acceso, 'exportar');
    return this.repositorio.contar(trx, visibilidad, (pedido as Pedido).criterios);
  }

  async filas(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<Celda[][]> {
    const gastos = await this.repositorio.listar(
      trx,
      await this.gastos.visibilidad(trx, acceso, 'exportar'),
      (pedido as Pedido).criterios,
      MAXIMO_EXPORTACION,
      0,
    );
    return [ENCABEZADOS, ...(await this.gastos.vistas(trx, gastos)).map(celdas)];
  }
}
