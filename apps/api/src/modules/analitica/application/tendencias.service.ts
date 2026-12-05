/**
 * HU-066: evolución mensual o trimestral. Cada serie sale del mismo cálculo y con los mismos
 * permisos que su indicador (HU-043 y HU-015), y aparece solo si su módulo está habilitado.
 */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { sumar } from '../../../shared/dinero';
import { ErrorValidacion } from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { ReporteComprasService } from '../../compras';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import { GastosService } from '../../gastos';
import { DirectorioService } from '../../organizacion';
import { indicador, IndicadoresService } from '../../solicitudes';
import {
  type Agrupacion,
  amplitudEnMeses,
  MAXIMO_MESES,
  type Periodo,
  periodos,
  sumarMeses,
  ultimoDia,
} from '../domain/periodos';
import { GeneradorPdfTendencias } from './impresion';

export interface CriteriosTendencia {
  /** `AAAA-MM`. Sin indicar: los últimos doce meses. */
  desde?: string;
  hasta?: string;
  agrupacion: Agrupacion;
  areaId?: string;
}

export interface Serie {
  clave: string;
  titulo: string;
  valores: (number | null)[];
  textos: string[];
}

export interface Tendencias {
  desde: string;
  hasta: string;
  agrupacion: Agrupacion;
  periodos: { clave: string; etiqueta: string }[];
  series: Serie[];
  /** Las que la persona puede usar como filtro. */
  areas: { id: string; nombre: string }[];
}

interface Rango {
  desde: string;
  hasta: string;
  areaId?: string;
}

const SIN_DATOS = 'Sin datos';

function serie(
  clave: string,
  titulo: string,
  valores: (number | null)[],
  texto: (valor: number) => string,
): Serie {
  return {
    clave,
    titulo,
    valores,
    textos: valores.map((v) => (v === null ? SIN_DATOS : texto(v))),
  };
}

@Injectable()
export class TendenciasService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly solicitudes: IndicadoresService,
    private readonly gastos: GastosService,
    private readonly compras: ReporteComprasService,
    private readonly auditoria: AuditoriaService,
    private readonly impresor: GeneradorPdfTendencias,
  ) {}

  consultar(acceso: ContextoAcceso, criterios: CriteriosTendencia): Promise<Tendencias> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) =>
      this.calcular(trx, acceso, await this.empresa(trx, acceso.empresaId), criterios),
    );
  }

  /** CA2: con los mismos filtros y permisos, la fecha y quién lo generó. */
  async imprimir(
    acceso: ContextoAcceso,
    criterios: CriteriosTendencia,
    origen: OrigenPeticion,
  ): Promise<Buffer> {
    const datos = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const empresa = await this.empresa(trx, acceso.empresaId);
      const tendencias = await this.calcular(trx, acceso, empresa, criterios);
      const personas = await this.directorio.integrantes(trx, [acceso.usuarioId]);
      const area = tendencias.areas.find((a) => a.id === criterios.areaId)?.nombre;
      const filtros = [
        `Periodo: ${tendencias.desde} a ${tendencias.hasta}`,
        `Agrupación: ${tendencias.agrupacion === 'mes' ? 'mensual' : 'trimestral'}`,
        `Área: ${area ?? (criterios.areaId ? 'no disponible' : 'todas las autorizadas')}`,
      ];
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'reporte.exportacion',
          entidad: 'reporte',
          entidadId: null,
          resultado: 'exito',
          detalle: { reporte: 'tendencias', formato: 'pdf', filtro: filtros.join('; ') },
        },
        origen,
      );
      return {
        empresa: empresa.razonSocial,
        autor: personas.get(acceso.usuarioId)?.nombre ?? '',
        generado: this.momento(empresa),
        filtros,
        periodos: tendencias.periodos.map((p) => p.etiqueta),
        series: tendencias.series,
      };
    });
    return this.impresor.generar(datos);
  }

  private async calcular(
    trx: Transaccion,
    acceso: ContextoAcceso,
    empresa: Empresa,
    { agrupacion, areaId, ...pedido }: CriteriosTendencia,
  ): Promise<Tendencias> {
    const hasta = pedido.hasta ?? diaEn(empresa.zonaHoraria, this.reloj.ahora()).slice(0, 7);
    const desde = pedido.desde ?? sumarMeses(hasta, -11);
    const meses = amplitudEnMeses(desde, hasta);
    if (meses < 1) {
      throw new ErrorValidacion('El inicio debe ser anterior o igual al fin.', 'desde');
    }
    if (meses > MAXIMO_MESES) {
      throw new ErrorValidacion(`Elija como máximo ${MAXIMO_MESES} meses.`, 'desde');
    }
    const lista = periodos(desde, hasta, agrupacion);
    const rango: Rango = { desde: `${desde}-01`, hasta: ultimoDia(hasta), areaId };

    const series: Serie[] = [];
    if (acceso.modulos.includes('solicitudes')) {
      series.push(...(await this.deSolicitudes(trx, acceso, empresa, rango, lista)));
    }
    if (this.alcanza(acceso, 'gastos')) {
      const porMes = await this.gastos.aprobadoPorMes(trx, acceso, rango);
      series.push(this.importes('gasto', 'Gasto aprobado', empresa.moneda, porMes, lista));
    }
    if (this.alcanza(acceso, 'compras')) {
      const porMes = await this.compras.emitidoPorMes(trx, acceso, rango);
      series.push(this.importes('compras', 'Compras emitidas', empresa.moneda, porMes, lista));
    }

    return {
      desde,
      hasta,
      agrupacion,
      periodos: lista.map(({ clave, etiqueta }) => ({ clave, etiqueta })),
      series,
      areas: await this.areas(trx, acceso),
    };
  }

  private alcanza(acceso: ContextoAcceso, modulo: 'gastos' | 'compras'): boolean {
    return acceso.modulos.includes(modulo) && acceso.efectivos.permisos.has(`${modulo}.consultar`);
  }

  /** Cada etapa cuenta en el mes en que empezó, como en los indicadores. */
  private async deSolicitudes(
    trx: Transaccion,
    acceso: ContextoAcceso,
    empresa: Empresa,
    rango: Rango,
    lista: Periodo[],
  ): Promise<Serie[]> {
    const etapas = await this.solicitudes.etapas(trx, acceso, rango);
    const ahora = this.reloj.ahora();
    const indicadores = lista.map(({ meses }) =>
      indicador(
        etapas.filter((e) => meses.includes(diaEn(empresa.zonaHoraria, e.inicio).slice(0, 7))),
        ahora,
      ),
    );
    return [
      serie(
        'decididas',
        'Etapas de aprobación decididas',
        indicadores.map((i) => i.decididas),
        String,
      ),
      serie(
        'cumplimiento',
        'Cumplimiento de plazos',
        indicadores.map((i) => (i.cumplimiento === null ? null : Math.round(i.cumplimiento * 100))),
        (v) => `${v} %`,
      ),
      serie(
        'tiempo',
        'Tiempo promedio de decisión',
        indicadores.map((i) => i.promedioHoras),
        (v) => `${v} h`,
      ),
    ];
  }

  private importes(
    clave: string,
    titulo: string,
    moneda: string,
    porMes: Map<string, string>,
    lista: Periodo[],
  ): Serie {
    const totales = lista.map(({ meses }) => sumar(meses.map((m) => porMes.get(m) ?? '0')));
    return {
      clave,
      titulo,
      valores: totales.map(Number),
      textos: totales.map((t) => `${moneda} ${t}`),
    };
  }

  private async areas(
    trx: Transaccion,
    acceso: ContextoAcceso,
  ): Promise<{ id: string; nombre: string }[]> {
    const todas = await this.directorio.nombresDeAreas(trx);
    const visibles =
      acceso.efectivos.permisos.get('reportes.consultar') === 'empresa'
        ? [...todas.keys()]
        : await this.directorio.areasVisibles(trx, acceso.usuarioId);
    return visibles
      .map((id) => ({ id, nombre: todas.get(id) ?? '' }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  private momento(empresa: Empresa): string {
    const ahora = this.reloj.ahora();
    const [anio, mes, dia] = diaEn(empresa.zonaHoraria, ahora).split('-');
    const hora = new Intl.DateTimeFormat('en-GB', {
      timeZone: empresa.zonaHoraria,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(ahora);
    const fecha = empresa.formatoFecha.replace('DD', dia).replace('MM', mes).replace('YYYY', anio);
    return `${fecha} ${hora} (${empresa.zonaHoraria})`;
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
  }
}
