/** HU-044 y HU-045: los gastos que la persona puede ver y el resumen del reporte. */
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
import { GastosService, type VistaGasto } from './gastos.service';

const fragmento = (g: VistaGasto): Fragmento => ({
  tipo: 'gasto',
  id: g.id,
  titulo: `${g.codigo ?? 'Gasto'}: ${textoParaContexto(g.asunto, 150)}`,
  texto: textoParaContexto(
    [
      `Estado: ${g.estado}`,
      g.categoria ? `Categoría: ${g.categoria.nombre}` : null,
      g.importe ? `Importe: ${g.importe} ${g.moneda ?? ''}` : null,
      g.fecha ? `Fecha: ${g.fecha}` : null,
      g.proveedor ? `Proveedor: ${g.proveedor}` : null,
      g.area ? `Área: ${g.area.nombre}` : null,
      `Responsable: ${g.responsable.nombre}`,
    ]
      .filter(Boolean)
      .join('. '),
  ),
  // El gasto comparte identificador con la solicitud que lo tramita.
  enlace: `/solicitudes/${g.id}`,
});

@Injectable()
export class FuenteGastosIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'gasto' as const;
  readonly modulo = 'gastos';

  constructor(
    private readonly gastos: GastosService,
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
        (await this.gastos.listar(acceso, { buscar }, { pagina: 1, tamano: limite })).elementos,
    );
    return filas.map(fragmento);
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      return fragmento(await this.gastos.detalle(acceso, id));
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }

  /** Lo aprobado en los últimos 12 meses, por mes, área y categoría. */
  async reporte(acceso: ContextoAcceso): Promise<Fragmento | null> {
    const hasta = this.reloj.ahora().toISOString().slice(0, 10);
    const desde = `${Number(hasta.slice(0, 4)) - 1}${hasta.slice(4)}`;
    const i = await this.gastos.indicadores(acceso, { desde, hasta });
    const top = (barras: { nombre: string; total: string }[]) =>
      barras
        .slice(0, 5)
        .map((b) => `${b.nombre} ${b.total}`)
        .join(', ');
    return {
      tipo: 'reporte',
      id: 'gastos',
      titulo: `Reporte de gastos (${desde} a ${hasta})`,
      texto: textoParaContexto(
        [
          `Gasto aprobado: ${i.total} ${i.moneda}`,
          i.porArea.length > 0 ? `Por área: ${top(i.porArea)}` : null,
          i.porCategoria.length > 0 ? `Por categoría: ${top(i.porCategoria)}` : null,
          i.porMes.length > 0 ? `Por mes: ${top(i.porMes)}` : null,
        ]
          .filter(Boolean)
          .join('. '),
        1200,
      ),
      enlace: '/reportes/gastos-y-compras',
    };
  }
}
