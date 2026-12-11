/** HU-044 y HU-045: las órdenes de compra que la persona puede ver y el resumen del reporte. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { RecursoNoEncontrado } from '../../../shared/errores';
import {
  type Fragmento,
  type FuenteIA,
  FuentesIA,
  porPalabras,
  textoParaContexto,
} from '../../../shared/ia';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { OrdenesService, type VistaOrden } from './ordenes.service';
import { ReporteComprasService } from './reporte-compras.service';

const fragmento = (o: VistaOrden): Fragmento => ({
  tipo: 'orden',
  id: o.id,
  titulo: `Orden ${o.codigo}`,
  texto: textoParaContexto(
    [
      `Proveedor: ${o.proveedor.nombre}`,
      `Estado: ${o.estado}`,
      `Total: ${o.total} ${o.moneda}`,
      `Solicitud: ${o.solicitud.codigo}`,
      o.emitidaEn ? `Emitida el ${o.emitidaEn.toISOString().slice(0, 10)}` : 'Sin emitir',
      o.lineas.length > 0
        ? `Líneas: ${o.lineas
            .slice(0, 5)
            .map((l) => textoParaContexto(l.descripcion, 60))
            .join(', ')}`
        : null,
    ]
      .filter(Boolean)
      .join('. '),
  ),
  enlace: `/ordenes-compra/${o.id}`,
});

@Injectable()
export class FuenteComprasIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'orden' as const;
  readonly modulo = 'compras';

  constructor(
    private readonly ordenes: OrdenesService,
    private readonly reporte_: ReporteComprasService,
    private readonly reloj: Reloj,
    private readonly fuentes: FuentesIA,
  ) {}

  onModuleInit(): void {
    this.fuentes.registrar(this);
  }

  async buscar(acceso: ContextoAcceso, palabras: string[], limite: number): Promise<Fragmento[]> {
    const filas = await porPalabras(
      palabras,
      async (buscar) =>
        (await this.ordenes.listar(acceso, { buscar }, { pagina: 1, tamano: limite })).elementos,
    );
    return filas.map(fragmento);
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      return fragmento(await this.ordenes.detalle(acceso, id));
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }

  /** Lo emitido en los últimos 12 meses, por estado. */
  async reporte(acceso: ContextoAcceso): Promise<Fragmento | null> {
    const hasta = this.reloj.ahora().toISOString().slice(0, 10);
    const desde = `${Number(hasta.slice(0, 4)) - 1}${hasta.slice(4)}`;
    const i = await this.reporte_.indicadores(acceso, { desde, hasta });
    return {
      tipo: 'reporte',
      id: 'compras',
      titulo: `Reporte de compras (${desde} a ${hasta})`,
      texto: textoParaContexto(
        [
          `Total emitido: ${i.emitido} ${i.moneda}`,
          ...i.porEstado.map((e) => `${e.estado}: ${e.cantidad} orden(es), ${e.total} ${i.moneda}`),
        ].join('. '),
        1200,
      ),
      enlace: '/reportes/compras',
    };
  }
}
