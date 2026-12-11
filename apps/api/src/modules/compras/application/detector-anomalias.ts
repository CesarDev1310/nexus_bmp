/** HU-045 CA2: una orden emitida muy por encima de lo habitual con su proveedor. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { empresaDe, type Transaccion } from '../../../shared/base-de-datos';
import {
  type AnomaliaDetectada,
  atipicoPorMediana,
  criterioDeMediana,
  type DetectorDeAnomalias,
  DetectoresDeAnomalias,
  MESES_DE_HISTORIA,
  textoParaContexto,
} from '../../../shared/ia';
import { RepositorioEmpresas } from '../../empresas';
import { RepositorioOrdenes, RepositorioProveedores } from './repositorios';

const LOTE = 500;
/** El detector lee toda la empresa: no hay una persona cuyos borradores deban incluirse. */
const SIN_USUARIO = '00000000-0000-0000-0000-000000000000';
/** Las que comprometen a la empresa con el proveedor. */
const EMITIDAS = [
  'Emitida',
  'Recibida parcial',
  'Recibida completa',
  'Cerrada con saldo pendiente',
];
const formato = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2 });

@Injectable()
export class DetectorOrdenesAtipicas implements DetectorDeAnomalias, OnModuleInit {
  readonly regla = 'orden_sobre_mediana';
  readonly modulo = 'compras';

  constructor(
    private readonly ordenes: RepositorioOrdenes,
    private readonly proveedores: RepositorioProveedores,
    private readonly empresas: RepositorioEmpresas,
    private readonly detectores: DetectoresDeAnomalias,
  ) {}

  onModuleInit(): void {
    this.detectores.registrar(this);
  }

  async detectar(trx: Transaccion, ahora: Date): Promise<AnomaliaDetectada[]> {
    const desde = new Date(ahora);
    desde.setUTCMonth(desde.getUTCMonth() - MESES_DE_HISTORIA);
    const todas = [];
    for (let desplazamiento = 0; ; desplazamiento += LOTE) {
      const { ordenes } = await this.ordenes.listar(
        trx,
        { usuarioId: SIN_USUARIO, todaLaEmpresa: true, areas: [] },
        {},
        LOTE,
        desplazamiento,
      );
      todas.push(...ordenes);
      if (ordenes.length < LOTE) break;
    }
    const vigentes = todas.filter(
      (o) => EMITIDAS.includes(o.estado) && (o.emitidaEn ?? o.fechaCreacion) >= desde,
    );
    const empresa = await this.empresas.detalle(trx, await empresaDe(trx));
    const moneda = empresa?.moneda ?? '';
    const nombres = new Map(
      (await this.proveedores.varios(trx, [...new Set(vigentes.map((o) => o.proveedorId))])).map(
        (p) => [p.id, p.razonSocial] as const,
      ),
    );

    const porProveedor = new Map<string, typeof vigentes>();
    for (const o of vigentes) {
      porProveedor.set(o.proveedorId, [...(porProveedor.get(o.proveedorId) ?? []), o]);
    }
    const encontradas: AnomaliaDetectada[] = [];
    for (const [proveedorId, grupo] of porProveedor) {
      for (const orden of grupo) {
        const valor = Number(orden.totalBase);
        const otros = grupo.filter((o) => o.id !== orden.id).map((o) => Number(o.totalBase));
        const { atipico, mediana } = atipicoPorMediana(valor, otros);
        if (!atipico || mediana === null) continue;
        const proveedor = nombres.get(proveedorId) ?? 'Proveedor';
        encontradas.push({
          regla: this.regla,
          modulo: this.modulo,
          entidadTipo: 'orden',
          entidadId: orden.id,
          titulo: textoParaContexto(
            `Orden ${orden.codigo} de ${formato.format(valor)} ${moneda} con ${proveedor}`,
            190,
          ),
          criterio: criterioDeMediana({
            que: 'El total',
            categoria: proveedor,
            valor: `${formato.format(valor)} ${moneda}`,
            mediana: `${formato.format(mediana)} ${moneda}`,
            muestra: otros.length,
          }),
          valor,
          referencia: mediana,
          moneda,
          enlace: `/ordenes-compra/${orden.id}`,
        });
      }
    }
    return encontradas;
  }
}
