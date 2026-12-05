/** HU-031, HU-062 y HU-015: los gastos sobre el motor de solicitudes. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { esUuid } from '../../../shared/clave-tenant';
import { AccesoDenegado, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { ProcesosDeEmpresa, RepositorioEmpresas } from '../../empresas';
import { CentrosService, DirectorioService } from '../../organizacion';
import {
  type Envio,
  type SolicitudCambiada,
  SolicitudesDeGastoService,
  TiposDeSistema,
} from '../../solicitudes';
import { estadoDeGasto, GASTOS_ABIERTOS, leerGasto } from '../domain/gasto';
import { CatalogoGastoService } from './catalogo.service';
import {
  type Duplicado,
  type FiltroGastos,
  type Gasto,
  RepositorioCatalogoGasto,
  RepositorioGastos,
  type VisibilidadGastos,
} from './repositorios';

export interface Referencia {
  id: string;
  nombre: string;
}

export interface VistaGasto {
  id: string;
  codigo: string | null;
  asunto: string;
  estado: string;
  fecha: string | null;
  categoria: Referencia | null;
  tipo: string | null;
  area: Referencia | null;
  centroCosto: Referencia | null;
  proveedor: string | null;
  numeroComprobante: string | null;
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  importeBase: string | null;
  responsable: Referencia;
  fechaCreacion: Date;
  version: number;
}

export interface DetalleGasto extends VistaGasto {
  duplicados: Duplicado[];
  acciones: { anular: boolean };
}

export interface Opciones {
  categorias: (Referencia & { tipo: string })[];
  areas: Referencia[];
  centros: (Referencia & { codigo: string })[];
}

export interface Barra {
  nombre: string;
  total: string;
}

export interface IndicadoresGasto {
  moneda: string;
  total: string;
  porMes: Barra[];
  porArea: Barra[];
  porCategoria: Barra[];
}

const AMPLITUD = { propios: 0, area: 1, empresa: 2 } as const;

@Injectable()
export class GastosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioGastos,
    private readonly catalogo: RepositorioCatalogoGasto,
    private readonly sistemas: TiposDeSistema,
    private readonly solicitudes: SolicitudesDeGastoService,
    private readonly centros: CentrosService,
    private readonly directorio: DirectorioService,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeEmpresa,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.sistemas.registrar('gasto', {
      alEnviar: (trx, envio) => this.revisar(trx, envio),
      alCambiar: (trx, empresaId, solicitud) => this.reflejar(trx, empresaId, solicitud),
    });
    this.procesos.alContarAbiertos('gastos', (trx) =>
      this.repositorio.contarEnEstados(trx, GASTOS_ABIERTOS),
    );
  }

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroGastos,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaGasto>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibilidad = await this.visibilidad(trx, acceso);
      const gastos = await this.repositorio.listar(
        trx,
        visibilidad,
        filtro,
        consulta.tamano,
        desplazamiento(consulta),
      );
      const total = await this.repositorio.contar(trx, visibilidad, filtro);
      return pagina(await this.vistas(trx, gastos), total, consulta);
    });
  }

  /** Lo ve quien ve su solicitud, también quien solo tiene que decidirla. */
  detalle(acceso: ContextoAcceso, id: string): Promise<DetalleGasto> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const gasto = await this.visible(trx, acceso, id);
      const [vista] = await this.vistas(trx, [gasto]);
      return {
        ...vista,
        duplicados: await this.repositorio.duplicados(trx, gasto),
        acciones: {
          anular: acceso.efectivos.especiales.has('gastos.anular') && gasto.estado === 'Aprobado',
        },
      };
    });
  }

  /** HU-062 CA2: un gasto Aprobado no se edita; se anula con motivo y el permiso especial. */
  anular(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.visible(trx, acceso, id);
      if (!acceso.efectivos.especiales.has('gastos.anular')) {
        throw new AccesoDenegado('gasto', id);
      }
      await this.solicitudes.anularAprobada(trx, acceso, id, version, motivo);
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'gasto.anulacion',
          entidad: 'gasto',
          entidadId: id,
          resultado: 'exito',
          detalle: { motivo },
          cambios: [{ campo: 'estado', antes: 'Aprobado', despues: 'Anulado' }],
        },
        origen,
      );
    });
  }

  /** Lo que se elige al llenar un gasto o filtrar la lista. */
  opciones(acceso: ContextoAcceso): Promise<Opciones> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const elementos = await this.catalogo.listar(trx);
      const tipos = new Map(elementos.map((e) => [e.id, e.nombre]));
      return {
        categorias: CatalogoGastoService.vigentes(elementos).map((c) => ({
          id: c.id,
          nombre: c.nombre,
          tipo: tipos.get(c.tipoId as string) ?? '',
        })),
        areas: [...(await this.directorio.areasActivas(trx))].map(([id, nombre]) => ({
          id,
          nombre,
        })),
        centros: (await this.centros.todos(trx))
          .filter((c) => c.activo)
          .map(({ id, codigo, nombre }) => ({ id, codigo, nombre })),
      };
    });
  }

  /** HU-015 CA1 a CA3: gasto aprobado por mes, área y categoría, en moneda base. */
  indicadores(
    acceso: ContextoAcceso,
    periodo: Pick<FiltroGastos, 'desde' | 'hasta'>,
  ): Promise<IndicadoresGasto> {
    if (!acceso.efectivos.permisos.has('reportes.consultar')) throw new AccesoDenegado('reportes');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const sumas = await this.repositorio.sumar(
        trx,
        await this.visibilidad(trx, acceso, 'consultar', 'reportes.consultar'),
        periodo,
      );
      const areas = await this.directorio.nombresDeAreas(trx);
      const categorias = new Map((await this.catalogo.listar(trx)).map((c) => [c.id, c.nombre]));
      const barras = (
        filas: { clave: string | null; total: string }[],
        nombres: Map<string, string>,
      ): Barra[] =>
        filas
          .map((f) => ({ nombre: nombres.get(f.clave ?? '') ?? 'Sin dato', total: f.total }))
          .sort((a, b) => Number(b.total) - Number(a.total));
      return {
        moneda: (await this.empresa(trx, acceso.empresaId)).moneda,
        total: sumas.total,
        porMes: sumas.porMes.map((m) => ({ nombre: m.clave, total: m.total })),
        porArea: barras(sumas.porArea, areas),
        porCategoria: barras(sumas.porCategoria, categorias),
      };
    });
  }

  /** Con `otro`, rige el menor de los dos alcances. */
  async visibilidad(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion = 'consultar',
    otro?: string,
  ): Promise<VisibilidadGastos> {
    const claves = ['gastos.consultar', `gastos.${operacion}`, ...(otro ? [otro] : [])];
    const [alcance] = claves
      .map((c) => acceso.efectivos.permisos.get(c) ?? 'propios')
      .sort((a, b) => AMPLITUD[a] - AMPLITUD[b]);
    return {
      usuarioId: acceso.usuarioId,
      todaLaEmpresa: alcance === 'empresa',
      areas: alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
    };
  }

  async vistas(trx: Transaccion, gastos: Gasto[]): Promise<VistaGasto[]> {
    if (gastos.length === 0) return [];
    const catalogo = new Map((await this.catalogo.listar(trx)).map((c) => [c.id, c]));
    const areas = await this.directorio.nombresDeAreas(trx);
    const centros = new Map((await this.centros.todos(trx)).map((c) => [c.id, c]));
    const personas = await this.directorio.integrantes(trx);
    return gastos.map((g) => {
      const categoria = g.categoriaId ? catalogo.get(g.categoriaId) : undefined;
      const centro = g.centroCostoId ? centros.get(g.centroCostoId) : undefined;
      return {
        id: g.id,
        codigo: g.codigo,
        asunto: g.asunto,
        estado: g.estado,
        fecha: g.fecha,
        categoria: categoria ? { id: categoria.id, nombre: categoria.nombre } : null,
        tipo: categoria?.tipoId ? (catalogo.get(categoria.tipoId)?.nombre ?? null) : null,
        area: g.areaId ? { id: g.areaId, nombre: areas.get(g.areaId) ?? '' } : null,
        centroCosto: centro
          ? { id: centro.id, nombre: `${centro.codigo} · ${centro.nombre}` }
          : null,
        proveedor: g.proveedor,
        numeroComprobante: g.numeroComprobante,
        importe: g.importe,
        moneda: g.moneda,
        tipoCambio: g.tipoCambio,
        importeBase: g.importeBase,
        responsable: {
          id: g.solicitanteId,
          nombre: personas.get(g.solicitanteId)?.nombre ?? '',
        },
        fechaCreacion: g.fechaCreacion,
        version: g.version,
      };
    });
  }

  /** HU-031 CA2: lo que el formulario por sí solo no puede comprobar. */
  private async revisar(
    trx: Transaccion,
    { valores, anteriores, zonaHoraria }: Envio,
  ): Promise<void> {
    if ((valores.fecha as string) > diaEn(zonaHoraria, this.reloj.ahora())) {
      throw new ErrorValidacion('La fecha del gasto no puede ser futura.', 'fecha');
    }
    if (!(Number((valores.importe as { monto: string }).monto) > 0)) {
      throw new ErrorValidacion('El importe debe ser mayor que 0.', 'importe');
    }
    // Lo que ya tenía puede conservarse aunque después se haya desactivado.
    const nuevo = (campo: string) => valores[campo] !== anteriores?.[campo];
    const vigentes = CatalogoGastoService.vigentes(await this.catalogo.listar(trx));
    const categoria = await this.catalogo.buscar(trx, this.id(valores.categoria));
    if (
      categoria?.clase !== 'categoria' ||
      (nuevo('categoria') && !vigentes.some((c) => c.id === categoria.id))
    ) {
      throw new ErrorValidacion('Seleccione una categoría vigente.', 'categoria');
    }
    const area = this.id(valores.area);
    const areas = nuevo('area')
      ? await this.directorio.areasActivas(trx)
      : await this.directorio.nombresDeAreas(trx);
    if (!areas.has(area)) throw new ErrorValidacion('Seleccione un área activa.', 'area');
    const centro = await this.centros.buscar(trx, this.id(valores.centro_costo));
    // HU-061 CA2: un centro inactivo no admite operaciones nuevas.
    if (!centro || (nuevo('centro_costo') && !centro.activo)) {
      throw new ErrorValidacion('Seleccione un centro de costo activo.', 'centro_costo');
    }
  }

  /** Un identificador mal escrito se trata como uno que no existe. */
  private id(valor: unknown): string {
    return esUuid(valor as string) ? (valor as string) : NINGUNO;
  }

  private async reflejar(
    trx: Transaccion,
    empresaId: string,
    solicitud: SolicitudCambiada,
  ): Promise<void> {
    const { moneda } = await this.empresa(trx, empresaId);
    await this.repositorio.guardar(trx, {
      ...leerGasto(solicitud.valores, moneda),
      id: solicitud.id,
      codigo: solicitud.codigo,
      asunto: solicitud.asunto,
      solicitanteId: solicitud.solicitanteId,
      areaSolicitanteId: solicitud.areaId,
      estado: estadoDeGasto(solicitud.estado),
      fechaCreacion: solicitud.fechaCreacion,
      fechaModificacion: solicitud.fechaActualizacion,
      version: solicitud.version,
    });
  }

  private async visible(trx: Transaccion, acceso: ContextoAcceso, id: string): Promise<Gasto> {
    const gasto = await this.repositorio.buscar(trx, id);
    if (!gasto || !(await this.solicitudes.ve(trx, acceso, id))) {
      throw new RecursoNoEncontrado('gasto', id);
    }
    return gasto;
  }

  private async empresa(trx: Transaccion, id: string) {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
  }
}

const NINGUNO = '00000000-0000-0000-0000-000000000000';
