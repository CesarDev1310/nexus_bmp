/** HU-044: productos y existencias. El inventario se consulta con el permiso del módulo. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { RecursoNoEncontrado } from '../../../shared/errores';
import {
  type Fragmento,
  type FuenteIA,
  FuentesIA,
  porPalabras,
  textoParaContexto,
} from '../../../shared/ia';
import type { ContextoAcceso } from '../../accesos';
import { CatalogoInventarioService, type DetalleProducto } from './catalogo.service';

const fragmento = (p: DetalleProducto): Fragmento => ({
  tipo: 'producto',
  id: p.id,
  titulo: `${p.sku}: ${textoParaContexto(p.nombre, 150)}`,
  texto: textoParaContexto(
    [
      `Categoría: ${p.categoria}`,
      `Unidad: ${p.unidad}`,
      p.activo ? null : 'Inactivo',
      p.existencias.length > 0
        ? `Existencias: ${p.existencias
            .slice(0, 6)
            .map(
              (e) =>
                `${e.almacen} ${e.cantidad}${e.minimo ? ` (mínimo ${e.minimo})` : ''}${e.bajoMinimo ? ' BAJO EL MÍNIMO' : ''}`,
            )
            .join('; ')}`
        : 'Sin existencias registradas',
    ]
      .filter(Boolean)
      .join('. '),
  ),
  enlace: `/inventario/productos/${p.id}`,
});

@Injectable()
export class FuenteInventarioIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'producto' as const;
  readonly modulo = 'inventario';

  constructor(
    private readonly catalogo: CatalogoInventarioService,
    private readonly fuentes: FuentesIA,
  ) {}

  onModuleInit(): void {
    this.fuentes.registrar(this);
  }

  async buscar(acceso: ContextoAcceso, palabras: string[], limite: number): Promise<Fragmento[]> {
    const productos = await porPalabras(
      palabras,
      async (buscar) =>
        (await this.catalogo.productos(acceso, { buscar }, { pagina: 1, tamano: limite }))
          .elementos,
    );
    const detalles: Fragmento[] = [];
    for (const p of productos.slice(0, limite * 2)) {
      detalles.push(fragmento(await this.catalogo.producto(acceso, p.id)));
    }
    return detalles;
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      return fragmento(await this.catalogo.producto(acceso, id));
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }
}
