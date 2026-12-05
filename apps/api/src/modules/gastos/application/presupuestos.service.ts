/** HU-033: presupuestos por periodo, área y categoría, su ejecución y sus alertas. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { decimal } from '../../../shared/dinero';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import type { Celda } from '../../../shared/hojas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso, type Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { type Exportable, ExportacionesService, type Filtro } from '../../exportaciones';
import { NotificacionesService } from '../../notificaciones';
import { DirectorioService } from '../../organizacion';
import { cruzados, ejecucion, type Ejecucion, PERIODO, periodosDe } from '../domain/presupuesto';
import {
  type FiltroPresupuestos,
  type Presupuesto,
  RepositorioCatalogoGasto,
  RepositorioPresupuestos,
} from './repositorios';

interface Referencia {
  id: string;
  nombre: string;
}

export interface VistaPresupuesto extends Ejecucion {
  id: string;
  periodo: string;
  area: Referencia;
  categoria: Referencia;
  monto: string;
  estado: string;
  creadoPor: Referencia;
  aprobadoPor: Referencia | null;
  version: number;
  acciones: { editar: boolean; reemplazar: boolean; aprobar: boolean };
}

export interface Presupuestos {
  moneda: string;
  umbrales: number[];
  puedeGestionar: boolean;
  elementos: VistaPresupuesto[];
}

export interface DatosPresupuesto {
  periodo: string;
  areaId: string;
  categoriaId: string;
  monto: string;
}

/** Quien prepara presupuestos: registra y aprueba gastos de toda la empresa. */
const gestiona = (acceso: ContextoAcceso): boolean =>
  acceso.efectivos.permisos.get('gastos.crear') === 'empresa' &&
  acceso.efectivos.permisos.get('gastos.aprobar') === 'empresa';

const estadoCambiado = () =>
  new Conflicto('ESTADO_CAMBIADO', 'El estado del presupuesto ya no admite esta acción.');

const duplicado = () =>
  new Conflicto(
    'PRESUPUESTO_DUPLICADO',
    'Ya hay un presupuesto para ese periodo, área y categoría.',
    'periodo',
  );

interface Pedido extends Filtro {
  criterios: FiltroPresupuestos;
}

@Injectable()
export class PresupuestosService implements Exportable, OnModuleInit {
  readonly origen = 'presupuestos';
  readonly hoja = 'Presupuestos';
  readonly permiso = { modulo: 'gastos', operacion: 'exportar' } as const;
  readonly accion = 'presupuesto.exportacion';
  readonly entidad = 'presupuesto';

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioPresupuestos,
    private readonly catalogo: RepositorioCatalogoGasto,
    private readonly directorio: DirectorioService,
    private readonly accesos: AccesosService,
    private readonly empresas: RepositorioEmpresas,
    private readonly notificaciones: NotificacionesService,
    private readonly exportaciones: ExportacionesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  listar(acceso: ContextoAcceso, filtro: FiltroPresupuestos): Promise<Presupuestos> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const elementos = await this.repositorio.listar(
        trx,
        filtro,
        await this.areas(trx, acceso, 'consultar'),
      );
      return {
        moneda: await this.moneda(trx, acceso.empresaId),
        umbrales: await this.repositorio.umbrales(trx),
        puedeGestionar: gestiona(acceso),
        elementos: await this.vistas(trx, acceso, elementos),
      };
    });
  }

  historial(acceso: ContextoAcceso, id: string) {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const presupuesto = await this.visible(trx, acceso, id);
      const personas = await this.directorio.integrantes(trx);
      return (await this.repositorio.historial(trx, presupuesto.id)).map((e) => ({
        accion: e.accion,
        monto: e.monto,
        fecha: e.fecha,
        usuario: { id: e.usuarioId, nombre: personas.get(e.usuarioId)?.nombre ?? '' },
      }));
    });
  }

  crear(acceso: ContextoAcceso, datos: DatosPresupuesto, origen: OrigenPeticion): Promise<string> {
    this.exigirGestion(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      if (!PERIODO.test(datos.periodo)) {
        throw new ErrorValidacion('Use un año (2026) o un mes (2026-12).', 'periodo');
      }
      if (!(await this.directorio.areasActivas(trx)).has(datos.areaId)) {
        throw new ErrorValidacion('Seleccione un área activa.', 'areaId');
      }
      const categoria = await this.catalogo.buscar(trx, datos.categoriaId);
      if (categoria?.clase !== 'categoria' || !categoria.activo) {
        throw new ErrorValidacion('Seleccione una categoría vigente.', 'categoriaId');
      }
      const monto = this.monto(datos.monto);
      // CA1: sin duplicados. Para cambiar lo aprobado se prepara su reemplazo.
      if (await this.repositorio.deClave(trx, datos, 'Aprobado')) throw duplicado();
      return this.nuevo(trx, acceso, { ...datos, monto }, origen);
    });
  }

  /** CA1: lo aprobado cambia con una versión nueva que el Gerente general vuelve a aprobar. */
  reemplazar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    monto: string,
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigirGestion(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.visible(trx, acceso, id, true);
      if (actual.estado !== 'Aprobado') throw estadoCambiado();
      if (actual.version !== version) throw new ConflictoVersion();
      const { periodo, areaId, categoriaId } = actual;
      return this.nuevo(
        trx,
        acceso,
        { periodo, areaId, categoriaId, monto: this.monto(monto) },
        origen,
      );
    });
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    monto: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirGestion(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.visible(trx, acceso, id, true);
      if (actual.estado !== 'Borrador') throw estadoCambiado();
      if (actual.version !== version) throw new ConflictoVersion();
      const nuevo = this.monto(monto);
      const ahora = this.reloj.ahora();
      await this.repositorio.actualizar(trx, id, { monto: nuevo }, acceso.usuarioId, ahora);
      await this.anotar(trx, acceso, id, 'modificacion', nuevo);
      await this.auditar(trx, acceso, 'presupuesto.modificacion', id, origen, {
        montoAnterior: actual.monto,
        monto: nuevo,
      });
    });
  }

  /** CA1: lo aprueba el Gerente general y nunca quien lo preparó. */
  aprobar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.visible(trx, acceso, id, true);
      if (!(await this.esGerente(trx, acceso.usuarioId))) {
        throw new AccesoDenegado('presupuesto', id);
      }
      if (actual.estado !== 'Borrador') throw estadoCambiado();
      if (actual.version !== version) throw new ConflictoVersion();
      if (actual.creadoPor === acceso.usuarioId) {
        throw new Conflicto('NO_PUEDE_APROBAR_LO_PROPIO', 'No puede aprobar lo que preparó.');
      }
      const ahora = this.reloj.ahora();
      const anterior = await this.repositorio.deClave(trx, actual, 'Aprobado');
      if (anterior) {
        await this.repositorio.actualizar(
          trx,
          anterior.id,
          { estado: 'Reemplazado' },
          acceso.usuarioId,
          ahora,
        );
        await this.anotar(trx, acceso, anterior.id, 'reemplazo', anterior.monto);
      }
      await this.repositorio.actualizar(
        trx,
        id,
        { estado: 'Aprobado', aprobadoPor: acceso.usuarioId, aprobadoEn: ahora },
        acceso.usuarioId,
        ahora,
      );
      await this.anotar(trx, acceso, id, 'aprobacion', actual.monto);
      await this.auditar(trx, acceso, 'presupuesto.aprobacion', id, origen, {
        monto: actual.monto,
      });
      await this.evaluar(trx, acceso.empresaId, { ...actual, estado: 'Aprobado', alertados: [] });
    });
  }

  /** CA3. */
  configurarUmbrales(
    acceso: ContextoAcceso,
    umbrales: number[],
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirGestion(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const nuevos = [...new Set(umbrales)].sort((a, b) => a - b);
      await this.repositorio.guardarUmbrales(trx, acceso.empresaId, nuevos);
      for (const presupuesto of await this.repositorio.listar(trx, { estado: 'Aprobado' }, null)) {
        await this.evaluar(trx, acceso.empresaId, presupuesto);
      }
      await this.auditar(trx, acceso, 'presupuesto.umbrales', acceso.empresaId, origen, {
        umbrales: nuevos.join(', '),
      });
    });
  }

  /** Un gasto aprobado o anulado cambia lo ejecutado de los presupuestos que lo cubren. */
  async alCambiarGasto(
    trx: Transaccion,
    empresaId: string,
    gasto: { fecha: string | null; areaId: string | null; categoriaId: string | null },
  ): Promise<void> {
    const { fecha, areaId, categoriaId } = gasto;
    if (!fecha || !areaId || !categoriaId) return;
    for (const periodo of periodosDe(fecha)) {
      const vigente = await this.repositorio.deClave(
        trx,
        { periodo, areaId, categoriaId },
        'Aprobado',
      );
      if (vigente) await this.evaluar(trx, empresaId, vigente);
    }
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<number> {
    const areas = await this.areas(trx, acceso, 'exportar');
    return (await this.repositorio.listar(trx, (pedido as Pedido).criterios, areas)).length;
  }

  /** CA5. */
  async filas(trx: Transaccion, acceso: ContextoAcceso, pedido: Filtro): Promise<Celda[][]> {
    const areas = await this.areas(trx, acceso, 'exportar');
    const lista = await this.repositorio.listar(trx, (pedido as Pedido).criterios, areas);
    const moneda = await this.moneda(trx, acceso.empresaId);
    return [
      [
        'Periodo',
        'Área',
        'Categoría',
        'Estado',
        'Moneda',
        'Presupuesto',
        'Ejecutado',
        'Saldo',
        'Desviación %',
      ],
      ...(await this.vistas(trx, acceso, lista)).map((p) => [
        p.periodo,
        p.area.nombre,
        p.categoria.nombre,
        p.estado,
        moneda,
        Number(p.monto),
        Number(p.ejecutado),
        Number(p.saldo),
        p.porcentaje === null ? null : Number(p.porcentaje),
      ]),
    ];
  }

  /** CA3: una alerta por cruce. Si lo ejecutado baja, el umbral puede volver a avisar. */
  private async evaluar(
    trx: Transaccion,
    empresaId: string,
    presupuesto: Presupuesto,
  ): Promise<void> {
    const ejecutado = await this.repositorio.ejecutado(trx, presupuesto);
    const alcanzados = cruzados(presupuesto.monto, ejecutado, await this.repositorio.umbrales(trx));
    const nuevos = alcanzados.filter((u) => !presupuesto.alertados.includes(u));
    await this.repositorio.marcarAlertados(trx, presupuesto.id, alcanzados);
    if (nuevos.length === 0) return;
    const umbral = Math.max(...nuevos);
    const area = (await this.directorio.nombresDeAreas(trx)).get(presupuesto.areaId) ?? '';
    await this.notificaciones.notificar(trx, {
      empresaId,
      destinatarios: await this.destinatarios(trx, presupuesto.areaId),
      tipo: 'desviacion',
      // `alertados` ya evita repetirlo; cada cruce nuevo es un hecho distinto.
      claveEvento: `desviacion:${presupuesto.id}:${umbral}:${randomUUID()}`,
      titulo: `El presupuesto de ${area} (${presupuesto.periodo}) alcanzó el ${umbral} %`,
      asunto: 'Desviación presupuestaria',
      enlace: '/presupuestos',
      correo: { codigo: presupuesto.periodo, tipoSolicitud: 'Presupuesto', estado: `${umbral} %` },
    });
  }

  private async destinatarios(trx: Transaccion, areaId: string): Promise<string[]> {
    const responsables = await this.conRol(trx, 'financiero');
    const jefe = (await this.directorio.jefesDesde(trx, areaId)).find((j) => j !== null);
    return jefe ? [...new Set([...responsables, jefe])] : responsables;
  }

  private async esGerente(trx: Transaccion, usuarioId: string): Promise<boolean> {
    return (await this.conRol(trx, 'gerente')).includes(usuarioId);
  }

  private async conRol(trx: Transaccion, clave: 'financiero' | 'gerente'): Promise<string[]> {
    return this.accesos.usuariosConRol(trx, await this.accesos.rolPorClave(trx, clave));
  }

  private async nuevo(
    trx: Transaccion,
    acceso: ContextoAcceso,
    datos: DatosPresupuesto,
    origen: OrigenPeticion,
  ): Promise<string> {
    const id = randomUUID();
    const insertado = await this.repositorio.insertar(
      trx,
      acceso.empresaId,
      {
        ...datos,
        id,
        estado: 'Borrador',
        alertados: [],
        creadoPor: acceso.usuarioId,
        aprobadoPor: null,
        aprobadoEn: null,
        version: 1,
      },
      this.reloj.ahora(),
    );
    if (!insertado) throw duplicado();
    await this.anotar(trx, acceso, id, 'creacion', datos.monto);
    await this.auditar(trx, acceso, 'presupuesto.creacion', id, origen, {
      periodo: datos.periodo,
      monto: datos.monto,
    });
    return id;
  }

  private monto(valor: string): string {
    const monto = decimal(valor, 2);
    if (monto === null || Number(monto) < 0 || monto.length > 19) {
      throw new ErrorValidacion('Ingrese un monto de 0 o más con hasta 2 decimales.', 'monto');
    }
    return monto;
  }

  private async vistas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    lista: Presupuesto[],
  ): Promise<VistaPresupuesto[]> {
    const areas = await this.directorio.nombresDeAreas(trx);
    const categorias = new Map((await this.catalogo.listar(trx)).map((c) => [c.id, c.nombre]));
    const personas = await this.directorio.integrantes(trx);
    const persona = (id: string) => ({ id, nombre: personas.get(id)?.nombre ?? '' });
    const gerente = await this.esGerente(trx, acceso.usuarioId);
    const gestor = gestiona(acceso);
    const vistas: VistaPresupuesto[] = [];
    for (const p of lista) {
      vistas.push({
        id: p.id,
        periodo: p.periodo,
        area: { id: p.areaId, nombre: areas.get(p.areaId) ?? '' },
        categoria: { id: p.categoriaId, nombre: categorias.get(p.categoriaId) ?? '' },
        monto: p.monto,
        estado: p.estado,
        creadoPor: persona(p.creadoPor),
        aprobadoPor: p.aprobadoPor ? persona(p.aprobadoPor) : null,
        version: p.version,
        ...ejecucion(p.monto, await this.repositorio.ejecutado(trx, p)),
        acciones: {
          editar: gestor && p.estado === 'Borrador',
          reemplazar: gestor && p.estado === 'Aprobado',
          aprobar: gerente && p.estado === 'Borrador' && p.creadoPor !== acceso.usuarioId,
        },
      });
    }
    return vistas;
  }

  /** Null es toda la empresa. Con alcance de área, solo las suyas. */
  private async areas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion,
  ): Promise<string[] | null> {
    const alcance = acceso.efectivos.permisos.get(`gastos.${operacion}`);
    if (alcance === 'empresa') return null;
    return alcance === 'area' ? this.directorio.areasVisibles(trx, acceso.usuarioId) : [];
  }

  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
  ): Promise<Presupuesto> {
    const presupuesto = await this.repositorio.buscar(trx, id, bloquear);
    const areas = presupuesto ? await this.areas(trx, acceso, 'consultar') : null;
    if (!presupuesto || (areas && !areas.includes(presupuesto.areaId))) {
      throw new RecursoNoEncontrado('presupuesto', id);
    }
    return presupuesto;
  }

  private exigirGestion(acceso: ContextoAcceso): void {
    if (!gestiona(acceso)) throw new AccesoDenegado('presupuesto');
  }

  private async moneda(trx: Transaccion, empresaId: string): Promise<string> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa.moneda;
  }

  private anotar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    accion: 'creacion' | 'modificacion' | 'aprobacion' | 'reemplazo',
    monto: string,
  ): Promise<void> {
    return this.repositorio.anotar(trx, acceso.empresaId, id, {
      accion,
      monto,
      usuarioId: acceso.usuarioId,
      fecha: this.reloj.ahora(),
    });
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'presupuesto',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
