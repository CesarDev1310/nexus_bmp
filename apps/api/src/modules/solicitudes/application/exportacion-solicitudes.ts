/** HU-042: el listado de solicitudes como origen de exportación. */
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
import { ConsultasService, type CriteriosSolicitud } from './consultas.service';
import { type Fila, type Orden, RepositorioSolicitudes } from './repositorios';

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

interface Pedido extends Filtro {
  criterios: CriteriosSolicitud;
  orden: Orden;
}

@Injectable()
export class ExportacionSolicitudes implements Exportable, OnModuleInit {
  readonly origen = 'solicitudes';
  readonly hoja = 'Solicitudes';
  readonly permiso = { modulo: 'solicitudes', operacion: 'exportar' } as const;
  readonly accion = 'solicitud.exportacion';
  readonly entidad = 'solicitud';

  constructor(
    private readonly exportaciones: ExportacionesService,
    private readonly solicitudes: RepositorioSolicitudes,
    private readonly consultas: ConsultasService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<number> {
    const { criterios } = pedido as Pedido;
    const filtro = await this.consultas.filtro(trx, acceso, criterios, 'exportar');
    return this.solicitudes.contar(trx, filtro);
  }

  async filas(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<Celda[][]> {
    const { criterios, orden } = pedido as Pedido;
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
    return [ENCABEZADOS, ...filas.map(celdas)];
  }
}
