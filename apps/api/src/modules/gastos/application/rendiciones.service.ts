/**
 * HU-032: una rendición es una solicitud del tipo del sistema que agrupa gastos en borrador. Se
 * aprueba como cualquier solicitud y sus gastos toman su estado (D-27).
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { esUuid } from '../../../shared/clave-tenant';
import { importeEnBase, sumar } from '../../../shared/dinero';
import { Conflicto, ErrorValidacion } from '../../../shared/errores';
import type { Empresa } from '../../empresas';
import { RepositorioEmpresas } from '../../empresas';
import {
  type SolicitudCambiada,
  SolicitudesDeGastoService,
  TiposDeSistema,
} from '../../solicitudes';
import { RepositorioCatalogoGasto, RepositorioRendiciones } from './repositorios';

/** Los gastos que nombra una rendición, sin repetir. */
export function gastosNombrados(valores: Record<string, unknown>): string[] {
  const lista = Array.isArray(valores.gastos) ? (valores.gastos as { gasto?: unknown }[]) : [];
  return [
    ...new Set(
      lista.flatMap((item) =>
        typeof item?.gasto === 'string' && esUuid(item.gasto) ? [item.gasto] : [],
      ),
    ),
  ];
}

@Injectable()
export class RendicionesService implements OnModuleInit {
  constructor(
    private readonly repositorio: RepositorioRendiciones,
    private readonly catalogo: RepositorioCatalogoGasto,
    private readonly solicitudes: SolicitudesDeGastoService,
    private readonly sistemas: TiposDeSistema,
    private readonly empresas: RepositorioEmpresas,
  ) {}

  onModuleInit(): void {
    this.sistemas.registrar('rendicion', {
      completar: (trx, empresaId, rendicion) => this.completar(trx, empresaId, rendicion),
      alCambiar: (trx, empresaId, rendicion) => this.reflejar(trx, empresaId, rendicion),
    });
  }

  /** CA4: mientras una rendición lo retiene, un gasto no se envía ni se cancela solo. */
  async retenido(trx: Transaccion, gastoId: string): Promise<string | null> {
    const rendicion = (await this.repositorio.vigentes(trx, [gastoId])).get(gastoId);
    if (!rendicion) return null;
    return `Este gasto se tramita con la rendición ${rendicion.codigo ?? `"${rendicion.asunto}"`}.`;
  }

  /** CA5: lo anulado deja de sumar en la rendición que lo aprobó. */
  async descontar(
    trx: Transaccion,
    empresaId: string,
    gastoId: string,
    actorId: string,
    motivo: string,
  ): Promise<void> {
    const rendicion = (await this.repositorio.vigentes(trx, [gastoId])).get(gastoId);
    if (!rendicion) return;
    await this.solicitudes.ajustarImporte(
      trx,
      empresaId,
      rendicion.id,
      await this.repositorio.total(trx, rendicion.id),
      actorId,
      `Gasto anulado: ${motivo}`.slice(0, 2000),
    );
  }

  /** CA1 y CA2: cada gasto completo y con comprobante, y el total en moneda base. */
  private async completar(
    trx: Transaccion,
    empresaId: string,
    rendicion: SolicitudCambiada,
  ): Promise<Record<string, unknown>> {
    const ids = gastosNombrados(rendicion.valores);
    const empresa = await this.empresa(trx, empresaId);
    const categorias = new Map((await this.catalogo.listar(trx)).map((c) => [c.id, c.nombre]));
    const gastos: Record<string, string>[] = [];
    const comprobantes = new Set<string>();
    for (const id of ids) {
      const gasto = await this.propio(trx, rendicion, id);
      let completo;
      try {
        completo = await this.solicitudes.revisar(trx, empresaId, id);
      } catch (error) {
        if (!(error instanceof ErrorValidacion)) throw error;
        throw new ErrorValidacion(`"${gasto.asunto}": ${error.message}`, 'gastos');
      }
      const { proveedor, comprobante, categoria, fecha } = completo.valores as Record<
        string,
        string
      >;
      const clave = JSON.stringify([proveedor, comprobante]).toLocaleLowerCase('es');
      if (
        comprobantes.has(clave) ||
        (await this.repositorio.comprobanteEnUso(trx, proveedor, comprobante, id, rendicion.id))
      ) {
        throw new ErrorValidacion(
          `El comprobante ${comprobante} de ${proveedor} ya está en una rendición.`,
          'gastos',
        );
      }
      comprobantes.add(clave);
      gastos.push({
        gasto: id,
        fecha,
        categoria: categorias.get(categoria) ?? '',
        proveedor,
        comprobante,
        importeBase: importeEnBase(
          completo.importe,
          completo.moneda,
          completo.tipoCambio,
          empresa.moneda,
        ) as string,
      });
    }
    const { total: _anterior, ...valores } = rendicion.valores;
    void _anterior;
    if (gastos.length === 0) return { ...valores, gastos };
    return {
      ...valores,
      gastos,
      total: { monto: sumar(gastos.map((g) => g.importeBase)), moneda: empresa.moneda },
    };
  }

  /** CA3 y CA6: los gastos siguen a la rendición. */
  private async reflejar(
    trx: Transaccion,
    empresaId: string,
    rendicion: SolicitudCambiada,
  ): Promise<void> {
    const { id: rendicionId, estado } = rendicion;
    const antes = await this.repositorio.activosDe(trx, rendicionId);
    if (estado === 'Rechazada' || estado === 'Cancelada') {
      // Se sueltan primero: ya libres, vuelven a Borrador.
      await this.repositorio.soltar(trx, rendicionId);
      for (const gastoId of antes) {
        await this.solicitudes.acompanar(trx, empresaId, gastoId, 'Borrador');
      }
      return;
    }
    const ahora = gastosNombrados(rendicion.valores);
    for (const gastoId of antes.filter((g) => !ahora.includes(g))) {
      await this.repositorio.quitar(trx, { rendicionId, gastoId });
      await this.solicitudes.acompanar(trx, empresaId, gastoId, 'Borrador');
    }
    for (const gastoId of ahora.filter((g) => !antes.includes(g))) {
      await this.propio(trx, rendicion, gastoId);
      await this.repositorio.enlazar(trx, empresaId, { rendicionId, gastoId });
    }
    if (estado === 'Borrador' || estado === 'Cerrada') return;
    for (const gastoId of ahora) {
      await this.solicitudes.acompanar(trx, empresaId, gastoId, estado);
    }
  }

  /** El gasto, solo si es de quien rinde y ninguna otra rendición lo tiene. */
  private async propio(trx: Transaccion, rendicion: SolicitudCambiada, gastoId: string) {
    const gasto = await this.solicitudes.buscar(trx, 'gasto', gastoId, true);
    if (!gasto || gasto.solicitanteId !== rendicion.solicitanteId) {
      throw new ErrorValidacion('Solo puede rendir gastos registrados por usted.', 'gastos');
    }
    const otra = (await this.repositorio.vigentes(trx, [gastoId])).get(gastoId);
    if (otra && otra.id !== rendicion.id) {
      throw new Conflicto(
        'GASTO_EN_OTRA_RENDICION',
        `"${gasto.asunto}" ya está en otra rendición.`,
        'gastos',
      );
    }
    if (!otra && gasto.estado !== 'Borrador') {
      throw new ErrorValidacion(`"${gasto.asunto}" ya se envió: no puede rendirse.`, 'gastos');
    }
    return gasto;
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
  }
}
