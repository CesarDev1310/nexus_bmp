/** HU-084: el listado de tareas como origen de exportación. */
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
import { type FiltroTareas, RepositorioTareas } from './repositorio-tareas';
import { TareasService, type VistaTarea } from './tareas.service';

const ENCABEZADOS = [
  'Título',
  'Prioridad',
  'Estado',
  'Responsable',
  'Área',
  'Fecha límite',
  'Completada',
  'Cumplimiento',
  'Creada por',
];

interface Pedido extends Filtro {
  criterios: FiltroTareas;
}

@Injectable()
export class ReporteTareas implements Exportable, OnModuleInit {
  readonly origen = 'tareas';
  readonly hoja = 'Tareas';
  readonly permiso = { modulo: 'tareas', operacion: 'exportar' } as const;
  readonly accion = 'tarea.exportacion';
  readonly entidad = 'tarea';

  constructor(
    private readonly exportaciones: ExportacionesService,
    private readonly repositorio: RepositorioTareas,
    private readonly tareas: TareasService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<number> {
    return this.repositorio.contar(
      trx,
      await this.tareas.visibilidad(trx, acceso, 'exportar'),
      await this.tareas.consulta(trx, acceso, (pedido as Pedido).criterios),
    );
  }

  async filas(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<Celda[][]> {
    const tareas = await this.repositorio.listar(
      trx,
      await this.tareas.visibilidad(trx, acceso, 'exportar'),
      await this.tareas.consulta(trx, acceso, (pedido as Pedido).criterios),
      MAXIMO_EXPORTACION,
      0,
    );
    const celdas = (t: VistaTarea): Celda[] => [
      t.titulo,
      t.prioridad,
      t.estado,
      t.responsable?.nombre ?? null,
      t.area?.nombre ?? null,
      t.fechaLimite,
      t.completadaEn ? t.completadaEn.toISOString().slice(0, 10) : null,
      t.cumplimiento,
      t.creadaPor.nombre,
    ];
    return [ENCABEZADOS, ...(await this.tareas.vistas(trx, acceso, tareas)).map(celdas)];
  }
}
