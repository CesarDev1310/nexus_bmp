/** HU-028: almacenes, productos y sus mínimos y máximos. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { cantidad, comparar } from '../domain/existencias';
import { MovimientosService } from './movimientos.service';
import {
  type Almacen,
  type Existencia,
  type FiltroProductos,
  type Producto,
  RepositorioInventario,
} from './repositorio-inventario';

export type DatosAlmacen = Pick<Almacen, 'codigo' | 'nombre' | 'ubicaciones' | 'activo'>;
export type DatosProducto = Pick<
  Producto,
  'sku' | 'nombre' | 'categoria' | 'unidad' | 'decimales' | 'activo'
>;

export interface DetalleProducto extends Producto {
  existencias: Existencia[];
}

export interface Limites {
  minimo: string | null;
  maximo: string | null;
}

@Injectable()
export class CatalogoInventarioService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioInventario,
    private readonly movimientos: MovimientosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  almacenes(acceso: ContextoAcceso): Promise<Almacen[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.almacenes(trx));
  }

  async crearAlmacen(
    acceso: ContextoAcceso,
    datos: DatosAlmacen,
    origen: OrigenPeticion,
  ): Promise<string> {
    const almacen: Almacen = { id: randomUUID(), ...limpio(datos), version: 1 };
    await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const nuevo = await this.repositorio.insertarAlmacen(
        trx,
        acceso.empresaId,
        almacen,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (!nuevo) throw codigoRepetido();
      await this.auditar(trx, acceso, 'almacen.creacion', 'almacen', almacen.id, origen);
    });
    return almacen.id;
  }

  editarAlmacen(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosAlmacen,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.repositorio.almacen(trx, id, true);
      if (!actual) throw new RecursoNoEncontrado('almacen', id);
      const nuevo: Almacen = { id, ...limpio(datos), version };
      if (!nuevo.activo && (await this.repositorio.tieneExistencias(trx, { almacenId: id }))) {
        throw new Conflicto('CON_EXISTENCIAS', 'El almacén todavía tiene existencias.', 'activo');
      }
      const resultado = await this.repositorio.actualizarAlmacen(
        trx,
        nuevo,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'duplicado') throw codigoRepetido();
      if (resultado === 'version') throw new ConflictoVersion();
      const cambios = diferencias<Almacen>(actual, nuevo, [
        'codigo',
        'nombre',
        'ubicaciones',
        'activo',
      ]);
      await this.auditar(trx, acceso, 'almacen.modificacion', 'almacen', id, origen, cambios);
    });
  }

  productos(
    acceso: ContextoAcceso,
    filtro: FiltroProductos,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Producto>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) =>
      pagina(
        await this.repositorio.productos(trx, filtro, consulta.tamano, desplazamiento(consulta)),
        await this.repositorio.contarProductos(trx, filtro),
        consulta,
      ),
    );
  }

  producto(acceso: ContextoAcceso, id: string): Promise<DetalleProducto> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const producto = await this.exigirProducto(trx, id);
      const existencias = await this.repositorio.existencias(trx, { productoId: id }, 500, 0);
      return { ...producto, existencias };
    });
  }

  async crearProducto(
    acceso: ContextoAcceso,
    datos: DatosProducto,
    origen: OrigenPeticion,
  ): Promise<string> {
    const producto: Producto = { id: randomUUID(), ...datos, version: 1 };
    await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const nuevo = await this.repositorio.insertarProducto(
        trx,
        acceso.empresaId,
        producto,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (!nuevo) throw skuRepetido();
      await this.auditar(trx, acceso, 'producto.creacion', 'producto', producto.id, origen);
    });
    return producto.id;
  }

  editarProducto(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosProducto,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.exigirProducto(trx, id, true);
      const nuevo: Producto = { id, ...datos, version };
      // Con historial, cambiar la medida volvería ilegibles las cantidades ya registradas.
      if (await this.repositorio.tieneMovimientos(trx, id)) {
        if (nuevo.unidad !== actual.unidad) {
          throw new Conflicto('CON_MOVIMIENTOS', 'Ya tiene movimientos en esa unidad.', 'unidad');
        }
        if (nuevo.decimales < actual.decimales) {
          throw new Conflicto(
            'CON_MOVIMIENTOS',
            'Ya tiene movimientos con más decimales.',
            'decimales',
          );
        }
      }
      if (!nuevo.activo && (await this.repositorio.tieneExistencias(trx, { productoId: id }))) {
        throw new Conflicto('CON_EXISTENCIAS', 'El producto todavía tiene existencias.', 'activo');
      }
      const resultado = await this.repositorio.actualizarProducto(
        trx,
        nuevo,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'duplicado') throw skuRepetido();
      if (resultado === 'version') throw new ConflictoVersion();
      const cambios = diferencias<Producto>(actual, nuevo, [
        'sku',
        'nombre',
        'categoria',
        'unidad',
        'decimales',
        'activo',
      ]);
      await this.auditar(trx, acceso, 'producto.modificacion', 'producto', id, origen, cambios);
    });
  }

  /** CA3: 0 ≤ mínimo ≤ máximo; sin ambos, el producto deja de vigilarse en ese almacén. */
  fijarLimites(
    acceso: ContextoAcceso,
    productoId: string,
    almacenId: string,
    limites: Limites,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const producto = await this.exigirProducto(trx, productoId);
      const almacen = await this.repositorio.almacen(trx, almacenId);
      if (!almacen) throw new RecursoNoEncontrado('almacen', almacenId);
      const nuevos = this.validarLimites(producto, limites);
      const saldo = await this.repositorio.fijarLimites(
        trx,
        acceso.empresaId,
        productoId,
        almacenId,
        nuevos,
      );
      await this.movimientos.revisarMinimo(trx, acceso.empresaId, producto, almacen, saldo, [
        'limite',
        this.reloj.ahora().getTime(),
      ]);
      await this.auditar(trx, acceso, 'producto.limites', 'producto', productoId, origen, [
        {
          campo: `límites en ${almacen.codigo}`,
          antes: null,
          despues: nuevos ? `${nuevos.minimo} a ${nuevos.maximo}` : 'sin límites',
        },
      ]);
    });
  }

  private validarLimites(
    producto: Producto,
    { minimo, maximo }: Limites,
  ): { minimo: string; maximo: string } | null {
    if (minimo === null && maximo === null) return null;
    const leer = (texto: string | null, campo: string): string => {
      const valor = texto === null ? null : cantidad(texto, producto.decimales);
      if (valor === null) {
        throw new ErrorValidacion(
          `Ingrese un número no negativo con hasta ${producto.decimales} decimales.`,
          campo,
        );
      }
      return valor;
    };
    const leidos = { minimo: leer(minimo, 'minimo'), maximo: leer(maximo, 'maximo') };
    if (comparar(leidos.minimo, leidos.maximo) > 0) {
      throw new ErrorValidacion('El máximo no puede ser menor que el mínimo.', 'maximo');
    }
    return leidos;
  }

  private async exigirProducto(trx: Transaccion, id: string, bloquear = false): Promise<Producto> {
    const producto = await this.repositorio.producto(trx, id, bloquear);
    if (!producto) throw new RecursoNoEncontrado('producto', id);
    return producto;
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    entidad: string,
    id: string,
    origen: OrigenPeticion,
    cambios?: Cambio[],
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad,
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}

const limpio = (datos: DatosAlmacen): DatosAlmacen => ({
  ...datos,
  ubicaciones: [...new Set(datos.ubicaciones.map((u) => u.trim()).filter(Boolean))],
});

const codigoRepetido = () =>
  new Conflicto('CODIGO_DUPLICADO', 'Ya existe un almacén con ese código.', 'codigo');

const skuRepetido = () =>
  new Conflicto('SKU_DUPLICADO', 'Ya existe un producto con ese SKU.', 'sku');
