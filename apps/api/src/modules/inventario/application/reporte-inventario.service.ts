/**
 * HU-085: existencias, movimientos y activos como orígenes de exportación, y las opciones de sus
 * filtros. Los listados en pantalla son los de cada pantalla del módulo, con los mismos filtros.
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import type { Celda } from '../../../shared/hojas';
import type { ContextoAcceso } from '../../accesos';
import { RepositorioEmpresas } from '../../empresas';
import {
  type Exportable,
  ExportacionesService,
  type Filtro,
  MAXIMO_EXPORTACION,
} from '../../exportaciones';
import { DirectorioService } from '../../organizacion';
import { ActivosService, type CriteriosActivos } from './activos.service';
import {
  type FiltroExistencias,
  type FiltroMovimientos,
  RepositorioInventario,
} from './repositorio-inventario';

export type CriteriosMovimientos = Omit<FiltroMovimientos, 'zonaHoraria'>;

interface Referencia {
  id: string;
  nombre: string;
}

export interface OpcionesReporte {
  almacenes: Referencia[];
  areas: Referencia[];
  /** Quienes registraron movimientos o tienen activos a la vista. */
  responsables: Referencia[];
}

const porNombre = (a: Referencia, b: Referencia) => a.nombre.localeCompare(b.nombre, 'es');

const numero = (valor: string | null): number | null => (valor === null ? null : Number(valor));

const momento = (fecha: Date, zonaHoraria: string): string =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zonaHoraria,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(fecha);

const criterios = <T>(filtro: Filtro): T => filtro.criterios as T;

type Origen = Pick<Exportable, 'origen' | 'hoja' | 'entidad' | 'contar' | 'filas'>;

@Injectable()
export class ReporteInventarioService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly exportaciones: ExportacionesService,
    private readonly repositorio: RepositorioInventario,
    private readonly activos: ActivosService,
    private readonly directorio: DirectorioService,
    private readonly empresas: RepositorioEmpresas,
  ) {}

  onModuleInit(): void {
    for (const origen of [this.existencias(), this.movimientos(), this.inventarioDeActivos()]) {
      this.exportaciones.registrar({
        ...origen,
        permiso: { modulo: 'inventario', operacion: 'exportar' },
        accion: 'inventario.exportacion',
      });
    }
  }

  opciones(acceso: ContextoAcceso): Promise<OpcionesReporte> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const personas = await this.directorio.integrantes(trx);
      const ids = new Set([
        ...(await this.repositorio.autoresDeMovimientos(trx)),
        ...(await this.activos.responsablesALaVista(trx, acceso)),
      ]);
      const areas = await this.directorio.nombresDeAreas(trx);
      const toda = acceso.efectivos.permisos.get('inventario.consultar') === 'empresa';
      const visibles = new Set(
        toda ? areas.keys() : await this.directorio.areasVisibles(trx, acceso.usuarioId),
      );
      return {
        almacenes: (await this.repositorio.almacenes(trx)).map(({ id, nombre }) => ({
          id,
          nombre,
        })),
        areas: [...areas]
          .filter(([id]) => visibles.has(id))
          .map(([id, nombre]) => ({ id, nombre }))
          .sort(porNombre),
        responsables: [...ids]
          .map((id) => ({ id, nombre: personas.get(id)?.nombre ?? '' }))
          .sort(porNombre),
      };
    });
  }

  private existencias(): Origen {
    return {
      origen: 'existencias',
      hoja: 'Existencias',
      entidad: 'producto',
      contar: (trx, _acceso, filtro) =>
        this.repositorio.contarExistencias(trx, criterios<FiltroExistencias>(filtro)),
      filas: async (trx, _acceso, filtro) => {
        const filas = await this.repositorio.existencias(
          trx,
          criterios<FiltroExistencias>(filtro),
          MAXIMO_EXPORTACION,
          0,
        );
        return [
          ['SKU', 'Producto', 'Unidad', 'Almacén', 'Cantidad', 'Mínimo', 'Máximo', 'Bajo mínimo'],
          ...filas.map((f) => [
            f.sku,
            f.producto,
            f.unidad,
            f.almacen,
            numero(f.cantidad),
            numero(f.minimo),
            numero(f.maximo),
            f.bajoMinimo ? 'Sí' : 'No',
          ]),
        ];
      },
    };
  }

  private movimientos(): Origen {
    return {
      origen: 'movimientos',
      hoja: 'Movimientos',
      entidad: 'movimiento',
      contar: async (trx, acceso, filtro) =>
        this.repositorio.contarMovimientos(trx, await this.conZona(trx, acceso, filtro)),
      filas: async (trx, acceso, filtro) => this.filasDeMovimientos(trx, acceso, filtro),
    };
  }

  private async filasDeMovimientos(
    trx: Transaccion,
    acceso: ContextoAcceso,
    filtro: Filtro,
  ): Promise<Celda[][]> {
    const completo = await this.conZona(trx, acceso, filtro);
    const asientos = await this.repositorio.kardex(trx, completo, MAXIMO_EXPORTACION, 0);
    const personas = await this.directorio.integrantes(trx);
    return [
      [
        'Fecha',
        'Tipo',
        'SKU',
        'Producto',
        'Almacén',
        'Otro almacén',
        'Cantidad',
        'Saldo',
        'Motivo',
        'Responsable',
      ],
      ...asientos.map((a) => [
        momento(a.fecha, completo.zonaHoraria),
        a.tipo,
        a.sku,
        a.producto,
        a.almacen,
        a.otroAlmacen,
        numero(a.cantidad),
        numero(a.saldo),
        a.motivo,
        personas.get(a.responsableId)?.nombre ?? '',
      ]),
    ];
  }

  private inventarioDeActivos(): Origen {
    return {
      origen: 'activos',
      hoja: 'Activos',
      entidad: 'activo',
      contar: (trx, acceso, filtro) =>
        this.activos.contarParaExportar(trx, acceso, criterios<CriteriosActivos>(filtro)),
      filas: async (trx, acceso, filtro) => {
        const filas = await this.activos.paraExportar(
          trx,
          acceso,
          criterios<CriteriosActivos>(filtro),
          MAXIMO_EXPORTACION,
        );
        return [
          ['Código', 'Descripción', 'Serie', 'Ubicación', 'Estado', 'Responsable', 'Área'],
          ...filas.map((a) => [
            a.codigo,
            a.descripcion,
            a.serie,
            a.ubicacion,
            a.estado,
            a.responsable,
            a.area,
          ]),
        ];
      },
    };
  }

  private async conZona(
    trx: Transaccion,
    acceso: ContextoAcceso,
    filtro: Filtro,
  ): Promise<FiltroMovimientos> {
    const empresa = await this.empresas.detalle(trx, acceso.empresaId);
    return { ...criterios<CriteriosMovimientos>(filtro), zonaHoraria: empresa!.zonaHoraria };
  }
}
