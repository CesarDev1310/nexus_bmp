/** HU-045 CA2: un gasto aprobado muy por encima de lo habitual de su categoría. */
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
import { RepositorioCatalogoGasto, RepositorioGastos } from './repositorios';

const LOTE = 500;
/** El detector lee toda la empresa: no hay una persona cuyos borradores deban incluirse. */
const SIN_USUARIO = '00000000-0000-0000-0000-000000000000';

/** `AAAA-MM-DD` de hace `meses` meses. */
function haceMeses(ahora: Date, meses: number): string {
  const d = new Date(ahora);
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d.toISOString().slice(0, 10);
}

const formato = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2 });

@Injectable()
export class DetectorGastosAtipicos implements DetectorDeAnomalias, OnModuleInit {
  readonly regla = 'gasto_sobre_mediana';
  readonly modulo = 'gastos';

  constructor(
    private readonly gastos: RepositorioGastos,
    private readonly catalogo: RepositorioCatalogoGasto,
    private readonly empresas: RepositorioEmpresas,
    private readonly detectores: DetectoresDeAnomalias,
  ) {}

  onModuleInit(): void {
    this.detectores.registrar(this);
  }

  async detectar(trx: Transaccion, ahora: Date): Promise<AnomaliaDetectada[]> {
    const desde = haceMeses(ahora, MESES_DE_HISTORIA);
    const todos = [];
    for (let desplazamiento = 0; ; desplazamiento += LOTE) {
      const lote = await this.gastos.listar(
        trx,
        { usuarioId: SIN_USUARIO, todaLaEmpresa: true, areas: [] },
        { estado: 'Aprobado', desde },
        LOTE,
        desplazamiento,
      );
      todos.push(...lote);
      if (lote.length < LOTE) break;
    }
    const categorias = new Map((await this.catalogo.listar(trx)).map((c) => [c.id, c.nombre]));
    const empresa = await this.empresas.detalle(trx, await empresaDe(trx));
    const moneda = empresa?.moneda ?? '';

    const porCategoria = new Map<string, typeof todos>();
    for (const g of todos) {
      if (!g.categoriaId || g.importeBase === null) continue;
      porCategoria.set(g.categoriaId, [...(porCategoria.get(g.categoriaId) ?? []), g]);
    }
    const encontradas: AnomaliaDetectada[] = [];
    for (const [categoriaId, grupo] of porCategoria) {
      for (const gasto of grupo) {
        const valor = Number(gasto.importeBase);
        const otros = grupo.filter((g) => g.id !== gasto.id).map((g) => Number(g.importeBase));
        const { atipico, mediana } = atipicoPorMediana(valor, otros);
        if (!atipico || mediana === null) continue;
        const categoria = categorias.get(categoriaId) ?? 'Sin categoría';
        encontradas.push({
          regla: this.regla,
          modulo: this.modulo,
          entidadTipo: 'gasto',
          entidadId: gasto.id,
          titulo: textoParaContexto(
            `Gasto ${gasto.codigo ?? ''} de ${formato.format(valor)} ${moneda} en ${categoria}`,
            190,
          ),
          criterio: criterioDeMediana({
            que: 'El importe',
            categoria,
            valor: `${formato.format(valor)} ${moneda}`,
            mediana: `${formato.format(mediana)} ${moneda}`,
            muestra: otros.length,
          }),
          valor,
          referencia: mediana,
          moneda,
          // El gasto comparte identificador con su solicitud.
          enlace: `/solicitudes/${gasto.id}`,
        });
      }
    }
    return encontradas;
  }
}
