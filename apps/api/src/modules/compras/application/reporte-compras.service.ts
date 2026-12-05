/**
 * HU-082: solicitudes de compra y órdenes en un solo listado. Y HU-015 CA1: órdenes por estado
 * y monto emitido.
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { importeEnBase, sumar } from '../../../shared/dinero';
import { AccesoDenegado } from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { Celda } from '../../../shared/hojas';
import type { Alcance, ContextoAcceso } from '../../accesos';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import {
  type Exportable,
  ExportacionesService,
  type Filtro,
  MAXIMO_EXPORTACION,
} from '../../exportaciones';
import { DirectorioService } from '../../organizacion';
import { SolicitudesDeCompraService } from '../../solicitudes';
import { RepositorioOrdenes, RepositorioProveedores } from './repositorios';

export interface FiltroReporte {
  desde?: string;
  hasta?: string;
  areaId?: string;
  /** Quien pidió la compra o quien creó la orden. */
  responsableId?: string;
  /** Una solicitud no tiene proveedor: al filtrar por uno solo quedan órdenes. */
  proveedorId?: string;
  estado?: string;
}

interface Referencia {
  id: string;
  nombre: string;
}

export interface FilaCompra {
  clase: 'Solicitud' | 'Orden';
  id: string;
  codigo: string;
  /** Envío de la solicitud; emisión de la orden, o su creación si no se ha emitido. */
  fecha: string;
  area: Referencia | null;
  responsable: Referencia;
  proveedor: Referencia | null;
  estado: string;
  moneda: string;
  importe: string;
  importeBase: string;
}

export interface IndicadoresCompra {
  moneda: string;
  /** Total emitido en moneda base. */
  emitido: string;
  porEstado: { estado: string; cantidad: number; total: string }[];
}

/** Las que comprometen a la empresa con el proveedor. */
const EMITIDAS: readonly string[] = [
  'Emitida',
  'Recibida parcial',
  'Recibida completa',
  'Cerrada con saldo pendiente',
];

const AMPLITUD: Record<Alcance, number> = { propios: 0, area: 1, empresa: 2 };

interface Pedido extends Filtro {
  criterios: FiltroReporte;
}

@Injectable()
export class ReporteComprasService implements Exportable, OnModuleInit {
  readonly origen = 'compras';
  readonly hoja = 'Compras';
  readonly permiso = { modulo: 'compras', operacion: 'exportar' } as const;
  readonly accion = 'orden.exportacion';
  readonly entidad = 'orden_compra';

  constructor(
    private readonly db: TenantDb,
    private readonly exportaciones: ExportacionesService,
    private readonly ordenes: RepositorioOrdenes,
    private readonly proveedores: RepositorioProveedores,
    private readonly compras: SolicitudesDeCompraService,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroReporte,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<FilaCompra>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const filas = await this.todas(trx, acceso, filtro, ['compras.consultar']);
      const inicio = desplazamiento(consulta);
      return pagina(filas.slice(inicio, inicio + consulta.tamano), filas.length, consulta);
    });
  }

  indicadores(
    acceso: ContextoAcceso,
    { desde, hasta }: Pick<FiltroReporte, 'desde' | 'hasta'>,
  ): Promise<IndicadoresCompra> {
    if (!acceso.efectivos.permisos.has('reportes.consultar')) throw new AccesoDenegado('reportes');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const permisos = ['compras.consultar', 'reportes.consultar'];
      const ordenes = (await this.todas(trx, acceso, { desde, hasta }, permisos)).filter(
        (f) => f.clase === 'Orden',
      );
      const estados = [...new Set(ordenes.map((o) => o.estado))].sort();
      return {
        moneda: (await this.empresa(trx, acceso.empresaId)).moneda,
        emitido: sumar(
          ordenes.filter((o) => EMITIDAS.includes(o.estado)).map((o) => o.importeBase),
        ),
        porEstado: estados.map((estado) => {
          const suyas = ordenes.filter((o) => o.estado === estado);
          return { estado, cantidad: suyas.length, total: sumar(suyas.map((o) => o.importeBase)) };
        }),
      };
    });
  }

  /** HU-066: órdenes emitidas por mes (`AAAA-MM`) en moneda base. */
  async emitidoPorMes(
    trx: Transaccion,
    acceso: ContextoAcceso,
    filtro: Pick<FiltroReporte, 'desde' | 'hasta' | 'areaId'>,
  ): Promise<Map<string, string>> {
    const permisos = ['compras.consultar', 'reportes.consultar'];
    const importes = new Map<string, string[]>();
    for (const fila of await this.todas(trx, acceso, filtro, permisos)) {
      if (fila.clase !== 'Orden' || !EMITIDAS.includes(fila.estado)) continue;
      const mes = fila.fecha.slice(0, 7);
      importes.set(mes, [...(importes.get(mes) ?? []), fila.importeBase]);
    }
    return new Map([...importes].map(([mes, lista]) => [mes, sumar(lista)]));
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<number> {
    return (await this.exportables(trx, acceso, pedido)).length;
  }

  async filas(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<Celda[][]> {
    const filas = await this.exportables(trx, acceso, pedido);
    return [
      [
        'Tipo',
        'Código',
        'Fecha',
        'Área',
        'Responsable',
        'Proveedor',
        'Estado',
        'Moneda',
        'Importe',
        'Importe en moneda base',
      ],
      ...filas.map((f) => [
        f.clase,
        f.codigo,
        f.fecha,
        f.area?.nombre ?? null,
        f.responsable.nombre,
        f.proveedor?.nombre ?? null,
        f.estado,
        f.moneda,
        Number(f.importe),
        Number(f.importeBase),
      ]),
    ];
  }

  private exportables(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro) {
    const permisos = ['compras.consultar', 'compras.exportar'];
    return this.todas(trx, acceso, (pedido as Pedido).criterios, permisos);
  }

  /** Lo que alcanzan los permisos indicados (rige el menor), filtrado y de lo más reciente. */
  private async todas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    filtro: FiltroReporte,
    permisos: string[],
  ): Promise<FilaCompra[]> {
    const [alcance] = permisos
      .map((p) => acceso.efectivos.permisos.get(p) ?? 'propios')
      .sort((a, b) => AMPLITUD[a] - AMPLITUD[b]);
    const yo = acceso.usuarioId;
    const areas = alcance === 'area' ? await this.directorio.areasVisibles(trx, yo) : [];
    const alcanza = (areaId: string | null, ...personas: string[]) =>
      alcance === 'empresa' || personas.includes(yo) || areas.includes(areaId ?? '');

    const empresa = await this.empresa(trx, acceso.empresaId);
    const personas = await this.directorio.integrantes(trx);
    const nombres = await this.directorio.nombresDeAreas(trx);
    const persona = (id: string) => ({ id, nombre: personas.get(id)?.nombre ?? '' });
    const area = (id: string | null) => (id ? { id, nombre: nombres.get(id) ?? '' } : null);
    const dia = (fecha: Date) => diaEn(empresa.zonaHoraria, fecha);

    const { ordenes } = await this.ordenes.listar(
      trx,
      { usuarioId: yo, todaLaEmpresa: alcance === 'empresa', areas },
      { proveedorId: filtro.proveedorId },
      MAXIMO_EXPORTACION,
      0,
    );
    const proveedores = new Map(
      (
        await this.proveedores.varios(
          trx,
          ordenes.map((o) => o.proveedorId),
        )
      ).map((p) => [p.id, p.razonSocial]),
    );
    const deOrdenes: FilaCompra[] = ordenes.map((o) => ({
      clase: 'Orden',
      id: o.id,
      codigo: o.codigo,
      fecha: dia(o.emitidaEn ?? o.fechaCreacion),
      area: area(o.areaId),
      responsable: persona(o.creadoPor),
      proveedor: { id: o.proveedorId, nombre: proveedores.get(o.proveedorId) ?? '' },
      estado: o.estado,
      moneda: o.moneda,
      importe: o.total,
      importeBase: o.totalBase,
    }));
    const deSolicitudes: FilaCompra[] = filtro.proveedorId
      ? []
      : (await this.compras.enviadas(trx))
          .filter((s) => alcanza(s.areaId, s.solicitanteId))
          .map((s) => ({
            clase: 'Solicitud',
            id: s.id,
            codigo: s.codigo,
            fecha: dia(s.fechaEnvio),
            area: area(s.areaId),
            responsable: persona(s.solicitanteId),
            proveedor: null,
            estado: s.estado,
            moneda: s.moneda,
            importe: s.total,
            importeBase: importeEnBase(s.total, s.moneda, s.tipoCambio, empresa.moneda) as string,
          }));

    return [...deSolicitudes, ...deOrdenes]
      .filter(
        (f) =>
          (!filtro.desde || f.fecha >= filtro.desde) &&
          (!filtro.hasta || f.fecha <= filtro.hasta) &&
          (!filtro.areaId || f.area?.id === filtro.areaId) &&
          (!filtro.responsableId || f.responsable.id === filtro.responsableId) &&
          (!filtro.estado || f.estado === filtro.estado),
      )
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.codigo.localeCompare(a.codigo));
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
  }
}
