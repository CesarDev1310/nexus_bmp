/** HU-025: órdenes de compra desde solicitudes aprobadas. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { centimos, decimal, importeEnBase, totalDeLinea } from '../../../shared/dinero';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import { idempotente } from '../../../shared/idempotencia';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { DocumentosService } from '../../documentos';
import { type Empresa, ProcesosDeEmpresa, RepositorioEmpresas } from '../../empresas';
import { MovimientosService } from '../../inventario';
import { DirectorioService } from '../../organizacion';
import { type SolicitudDeCompra, SolicitudesDeCompraService } from '../../solicitudes';
import {
  armarLineas,
  type LineaAprobada,
  ORDENES_ABIERTAS,
  type OrdenConLineas,
  type Pedido,
  pendientes,
  sePuedeAnular,
  superaLoAprobado,
  totalDeOrden,
} from '../domain/orden';
import { ORDENES_POR_RECIBIR, porRecibir, type Recibido, recibir } from '../domain/recepcion';
import { GeneradorPdf } from './impresion';
import { gestionaCompras } from './proveedores.service';
import {
  type CambiosOrden,
  type FiltroOrdenes,
  type OrdenVisible,
  type RecepcionGuardada,
  RepositorioOrdenes,
  RepositorioProveedores,
  type VisibilidadOrdenes,
} from './repositorios';

export interface DatosOrden {
  proveedorId: string;
  /** Sin indicarla, la de la solicitud con su tipo de cambio. */
  moneda?: string;
  tipoCambio?: string;
  observaciones?: string;
  lineas: Pedido[];
}

export interface VistaOrden {
  id: string;
  codigo: string;
  estado: string;
  solicitud: { id: string; codigo: string };
  proveedor: { id: string; nombre: string; identificador: string };
  moneda: string;
  tipoCambio: string | null;
  total: string;
  totalBase: string;
  observaciones: string;
  motivo: string | null;
  emitidaEn: Date | null;
  fechaCreacion: Date;
  creadoPor: { id: string; nombre: string };
  version: number;
  lineas: (OrdenConLineas['lineas'][number] & { total: string; porRecibir: string })[];
  acciones: {
    editar: boolean;
    emitir: boolean;
    anular: boolean;
    cerrar: boolean;
    recibir: boolean;
  };
}

export type DetalleOrden = VistaOrden & {
  recepciones: (Omit<RecepcionGuardada, 'registradoPor'> & {
    registradoPor: { id: string; nombre: string };
  })[];
};

export interface DatosRecepcion {
  version: number;
  /** `AAAA-MM-DD`: el día en que llegó. */
  fecha: string;
  observaciones?: string;
  lineas: Recibido[];
}

export interface CompraDisponible {
  id: string;
  codigo: string;
  asunto: string;
  moneda: string;
  tipoCambio: string | null;
  total: string;
  lineas: (LineaAprobada & { pendiente: string })[];
}

const estadoCambiado = () =>
  new Conflicto('ESTADO_CAMBIADO', 'El estado de la orden ya no admite esta acción.');

@Injectable()
export class OrdenesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioOrdenes,
    private readonly proveedores: RepositorioProveedores,
    private readonly compras: SolicitudesDeCompraService,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeEmpresa,
    private readonly directorio: DirectorioService,
    private readonly documentos: DocumentosService,
    private readonly movimientos: MovimientosService,
    private readonly pdf: GeneradorPdf,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.procesos.alContarAbiertos('compras', (trx) =>
      this.repositorio.contar(trx, ORDENES_ABIERTAS),
    );
    this.procesos.alComprobarImportes((trx) => this.repositorio.hayAlguna(trx));
    // CA5: los comprobantes heredan la visibilidad de la orden.
    this.documentos.registrarEntidad('orden', async (trx, acceso, id) => {
      const orden = await this.repositorio.buscar(trx, id);
      if (!orden || !(await this.laVe(trx, acceso, orden))) return null;
      return { areaId: orden.areaId, editable: orden.estado === 'Borrador' };
    });
  }

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroOrdenes,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaOrden>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { ordenes, total } = await this.repositorio.listar(
        trx,
        await this.visibilidad(trx, acceso),
        filtro,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(await this.vistas(trx, acceso, ordenes), total, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<DetalleOrden> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const orden = await this.visible(trx, acceso, id);
      const [vista] = await this.vistas(trx, acceso, [orden]);
      const recepciones = await this.repositorio.recepciones(trx, id);
      const personas = await this.directorio.integrantes(trx);
      return {
        ...vista,
        recepciones: recepciones.map((r) => ({
          ...r,
          registradoPor: {
            id: r.registradoPor,
            nombre: personas.get(r.registradoPor)?.nombre ?? '',
          },
        })),
      };
    });
  }

  /**
   * HU-027: registra lo que llegó, cambia el estado de la orden y, en los bienes inventariables,
   * genera la entrada al almacén en la misma transacción.
   */
  registrarRecepcion(
    acceso: ContextoAcceso,
    id: string,
    datos: DatosRecepcion,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    if (!this.recibe(acceso)) throw new AccesoDenegado('orden_compra', id);
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = { empresaId, usuarioId, clave, contenido: ['recepcion', id, datos], ahora };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const orden = await this.visible(trx, acceso, id, true);
        this.exigirEstado(orden, ORDENES_POR_RECIBIR.includes(orden.estado), datos.version);
        const empresa = await this.empresa(trx, empresaId);
        const dia = (fecha: Date) => diaEn(empresa.zonaHoraria, fecha);
        if (datos.fecha > dia(ahora)) {
          throw new ErrorValidacion('La fecha no puede ser futura.', 'fecha');
        }
        if (datos.fecha < dia(orden.emitidaEn as Date)) {
          throw new ErrorValidacion('La fecha no puede ser anterior a la emisión.', 'fecha');
        }
        const resultado = recibir(orden.lineas, datos.lineas);
        if (typeof resultado === 'string') throw new ErrorValidacion(resultado, 'lineas');
        const alAlmacen = resultado.lineas
          .filter((l) => l.productoId)
          // Siempre en el mismo orden, para que dos recepciones no se bloqueen entre sí.
          .sort((a, b) =>
            `${a.productoId}${a.almacenId}`.localeCompare(`${b.productoId}${b.almacenId}`),
          );
        if (alAlmacen.length > 0 && !acceso.modulos.includes('inventario')) {
          throw new ErrorValidacion('El inventario no está habilitado.', 'lineas');
        }
        const recepcionId = randomUUID();
        // CA2: la entrada nace con la recepción, así que ocurre una sola vez.
        for (const linea of alAlmacen) {
          await this.movimientos.ingresar(trx, {
            empresaId,
            usuarioId,
            productoId: linea.productoId as string,
            almacenId: linea.almacenId as string,
            cantidad: linea.cantidad,
            motivo: `Recepción de la orden ${orden.codigo}`,
          });
        }
        await this.repositorio.insertarRecepcion(trx, empresaId, {
          id: recepcionId,
          ordenId: id,
          fecha: datos.fecha,
          observaciones: datos.observaciones?.trim() ?? '',
          registradoPor: usuarioId,
          fechaRegistro: ahora,
          lineas: resultado.lineas,
          acumulado: resultado.acumulado,
        });
        await this.cambiar(trx, acceso, id, { estado: resultado.estado });
        await this.auditar(trx, acceso, 'orden.recepcion', id, origen, {
          estado: resultado.estado,
          alAlmacen: alAlmacen.length,
        });
        return recepcionId;
      }),
    );
  }

  /** Compras o almacén: quien edita órdenes o registra inventario de toda la empresa. */
  private recibe(acceso: ContextoAcceso): boolean {
    return (
      gestionaCompras(acceso, 'editar') ||
      (acceso.modulos.includes('inventario') &&
        acceso.efectivos.permisos.get('inventario.crear') === 'empresa')
    );
  }

  /** Las solicitudes aprobadas a las que todavía les queda algo por ordenar. */
  disponibles(acceso: ContextoAcceso): Promise<CompraDisponible[]> {
    this.exigir(acceso, 'crear');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const aprobadas = await this.compras.aprobadas(trx);
      const ordenes = await this.repositorio.deSolicitudes(
        trx,
        aprobadas.map((s) => s.id),
      );
      return aprobadas.flatMap((solicitud) => {
        const queda = pendientes(
          solicitud.lineas,
          ordenes.filter((o) => o.solicitudId === solicitud.id),
        );
        const lineas = solicitud.lineas.map((l) => ({
          id: l.id,
          clase: l.clase,
          descripcion: l.descripcion,
          unidad: l.unidad,
          cantidad: l.cantidad,
          precio: l.precio,
          tasa: l.tasa,
          pendiente: queda.get(l.id) as string,
        }));
        if (!lineas.some((l) => Number(l.pendiente) > 0)) return [];
        const { id, codigo, asunto, moneda, tipoCambio, total } = solicitud;
        return [{ id, codigo, asunto, moneda, tipoCambio, total, lineas }];
      });
    });
  }

  crear(
    acceso: ContextoAcceso,
    solicitudId: string,
    datos: DatosOrden,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigir(acceso, 'crear');
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['orden', solicitudId, datos],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const solicitud = await this.aprobada(trx, solicitudId);
        const empresa = await this.empresa(trx, empresaId);
        const contenido = await this.contenido(trx, solicitud, empresa, datos, null);
        const id = randomUUID();
        const codigo = await this.compras.numerar(
          trx,
          empresaId,
          'orden',
          empresa.prefijoOrden,
          empresa.zonaHoraria,
        );
        await this.repositorio.insertar(trx, empresaId, {
          ...contenido,
          id,
          codigo,
          solicitudId,
          estado: 'Borrador',
          motivo: null,
          emitidaEn: null,
          creadoPor: usuarioId,
          fechaCreacion: ahora,
          version: 1,
        });
        await this.auditar(trx, acceso, 'orden.creacion', id, origen, { codigo });
        return id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosOrden,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud, orden } = await this.paraCambiar(trx, acceso, id);
      // CA4: lo emitido no se edita.
      this.exigirEstado(orden, orden.estado === 'Borrador', version);
      const empresa = await this.empresa(trx, acceso.empresaId);
      const { lineas, ...cambios } = await this.contenido(trx, solicitud, empresa, datos, id);
      await this.repositorio.reemplazarLineas(trx, acceso.empresaId, id, lineas);
      await this.cambiar(trx, acceso, id, cambios);
      await this.auditar(trx, acceso, 'orden.modificacion', id, origen, {
        totalAnterior: `${orden.moneda} ${orden.total}`,
        total: `${cambios.moneda} ${cambios.total}`,
      });
    });
  }

  emitir(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud, orden } = await this.paraCambiar(trx, acceso, id);
      this.exigirEstado(orden, orden.estado === 'Borrador', version);
      this.exigirAprobada(solicitud);
      await this.proveedorActivo(trx, orden.proveedorId);
      const empresa = await this.empresa(trx, acceso.empresaId);
      const aprobadoBase = importeEnBase(
        solicitud.total,
        solicitud.moneda,
        solicitud.tipoCambio,
        empresa.moneda,
      ) as string;
      const todas = await this.repositorio.deSolicitudes(trx, [solicitud.id]);
      if (superaLoAprobado(todas, aprobadoBase, empresa.toleranciaOrdenes)) {
        throw new Conflicto(
          'SUPERA_LO_APROBADO',
          `Las órdenes de ${solicitud.codigo} superarían lo aprobado ` +
            `(${empresa.moneda} ${aprobadoBase}) más la tolerancia permitida.`,
        );
      }
      await this.cambiar(trx, acceso, id, { estado: 'Emitida', emitidaEn: this.reloj.ahora() });
      await this.auditar(trx, acceso, 'orden.emision', id, origen);
    });
  }

  anular(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'eliminar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const orden = await this.visible(trx, acceso, id, true);
      this.exigirEstado(orden, sePuedeAnular(orden), version);
      await this.cambiar(trx, acceso, id, { estado: 'Anulada', motivo });
      await this.auditar(trx, acceso, 'orden.anulacion', id, origen, { motivo });
    });
  }

  /** CA6: lo que falta por recibir deja de esperarse. */
  cerrar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'eliminar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const orden = await this.visible(trx, acceso, id, true);
      this.exigirEstado(orden, orden.estado === 'Recibida parcial', version);
      await this.cambiar(trx, acceso, id, { estado: 'Cerrada con saldo pendiente', motivo });
      await this.auditar(trx, acceso, 'orden.cierre', id, origen, { motivo });
    });
  }

  imprimir(
    acceso: ContextoAcceso,
    id: string,
    origen: OrigenPeticion,
  ): Promise<{ nombre: string; contenido: Buffer }> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const orden = await this.visible(trx, acceso, id);
      const empresa = await this.empresa(trx, acceso.empresaId);
      const proveedor = await this.proveedores.buscar(trx, orden.proveedorId);
      if (!proveedor) throw new Error('orden sin proveedor');
      const contenido = await this.pdf.orden({
        empresa: {
          razonSocial: empresa.razonSocial,
          identificador: empresa.identificadorTributario,
          direccion: empresa.direccion,
          correo: empresa.correoContacto,
        },
        codigo: orden.codigo,
        estado: orden.estado,
        fecha: diaEn(empresa.zonaHoraria, orden.emitidaEn ?? orden.fechaCreacion),
        solicitud: orden.solicitudCodigo,
        proveedor: {
          razonSocial: proveedor.razonSocial,
          identificador: proveedor.identificador,
          contacto: `${proveedor.contactoNombre} · ${proveedor.contactoCorreo} · ${proveedor.contactoTelefono}`,
          condicionesPago: proveedor.condicionesPago,
        },
        lineas: orden.lineas.map((l) => ({
          ...l,
          total: totalDeLinea(l.cantidad, l.precio, l.tasa),
        })),
        moneda: orden.moneda,
        total: orden.total,
        observaciones: orden.observaciones,
      });
      await this.auditar(trx, acceso, 'orden.exportacion', id, origen);
      return { nombre: `${orden.codigo}.pdf`, contenido };
    });
  }

  /** Valida proveedor, moneda y líneas, y calcula los totales. */
  private async contenido(
    trx: Transaccion,
    solicitud: SolicitudDeCompra,
    empresa: Empresa,
    datos: DatosOrden,
    propia: string | null,
  ) {
    await this.proveedorActivo(trx, datos.proveedorId);
    const moneda = datos.moneda ?? solicitud.moneda;
    if (!Intl.supportedValuesOf('currency').includes(moneda)) {
      throw new ErrorValidacion('Use un código de moneda ISO 4217.', 'moneda');
    }
    let tipoCambio: string | null = null;
    if (moneda !== empresa.moneda) {
      const indicado =
        datos.tipoCambio ?? (moneda === solicitud.moneda ? solicitud.tipoCambio : null);
      tipoCambio = decimal(indicado, 6);
      if (tipoCambio === null || Number(tipoCambio) <= 0) {
        throw new ErrorValidacion('Indique un tipo de cambio mayor que 0.', 'tipoCambio');
      }
    }
    const otras = (await this.repositorio.deSolicitudes(trx, [solicitud.id])).filter(
      (o) => o.id !== propia,
    );
    const lineas = armarLineas(datos.lineas, solicitud.lineas, otras);
    if (typeof lineas === 'string') throw new ErrorValidacion(lineas, 'lineas');
    const total = totalDeOrden(lineas);
    const totalBase = importeEnBase(total, moneda, tipoCambio, empresa.moneda) as string;
    if (centimos(totalBase) >= 10n ** 18n) {
      throw new ErrorValidacion('El total es demasiado grande.', 'lineas');
    }
    return {
      proveedorId: datos.proveedorId,
      moneda,
      tipoCambio,
      total,
      totalBase,
      observaciones: datos.observaciones?.trim() ?? '',
      lineas,
    };
  }

  private async proveedorActivo(trx: Transaccion, id: string): Promise<void> {
    const proveedor = await this.proveedores.buscar(trx, id);
    if (!proveedor) throw new ErrorValidacion('El proveedor no existe.', 'proveedorId');
    // HU-023 CA4.
    if (!proveedor.activo) {
      throw new ErrorValidacion('El proveedor está inactivo.', 'proveedorId');
    }
  }

  /** Bloquea la solicitud: dos órdenes a la vez no pueden pasarse de lo aprobado. */
  private async aprobada(trx: Transaccion, solicitudId: string): Promise<SolicitudDeCompra> {
    const solicitud = await this.compras.buscar(trx, solicitudId, true);
    if (!solicitud) {
      throw new ErrorValidacion('La solicitud de compra no existe.', 'solicitudId');
    }
    this.exigirAprobada(solicitud);
    return solicitud;
  }

  private exigirAprobada(solicitud: SolicitudDeCompra): void {
    if (solicitud.estado !== 'Aprobada') {
      throw new Conflicto(
        'SOLICITUD_NO_APROBADA',
        'Solo se ordenan solicitudes de compra aprobadas.',
        'solicitudId',
      );
    }
  }

  /** Primero la solicitud y después la orden, siempre en ese orden para no interbloquear. */
  private async paraCambiar(trx: Transaccion, acceso: ContextoAcceso, id: string) {
    const previa = await this.visible(trx, acceso, id);
    const solicitud = await this.compras.buscar(trx, previa.solicitudId, true);
    if (!solicitud) throw new Error('orden sin solicitud de compra');
    return { solicitud, orden: await this.visible(trx, acceso, id, true) };
  }

  private exigirEstado(orden: OrdenVisible, admite: boolean, version: number): void {
    if (!admite) throw estadoCambiado();
    if (orden.version !== version) throw new ConflictoVersion();
  }

  private cambiar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    cambios: CambiosOrden,
  ): Promise<void> {
    return this.repositorio.actualizar(trx, id, cambios, acceso.usuarioId, this.reloj.ahora());
  }

  private exigir(acceso: ContextoAcceso, operacion: Operacion): void {
    if (!gestionaCompras(acceso, operacion)) throw new AccesoDenegado('orden_compra');
  }

  private async visibilidad(trx: Transaccion, acceso: ContextoAcceso): Promise<VisibilidadOrdenes> {
    const alcance = acceso.efectivos.permisos.get('compras.consultar');
    return {
      usuarioId: acceso.usuarioId,
      todaLaEmpresa: alcance === 'empresa',
      areas: alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
    };
  }

  private async laVe(
    trx: Transaccion,
    acceso: ContextoAcceso,
    orden: OrdenVisible,
  ): Promise<boolean> {
    if (!acceso.efectivos.permisos.has('compras.consultar')) return false;
    const { todaLaEmpresa, areas, usuarioId } = await this.visibilidad(trx, acceso);
    return (
      todaLaEmpresa ||
      orden.solicitanteId === usuarioId ||
      orden.creadoPor === usuarioId ||
      areas.includes(orden.areaId ?? '')
    );
  }

  /** La orden, solo si la persona puede verla; si no, no existe (D-09). */
  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
  ): Promise<OrdenVisible> {
    const orden = await this.repositorio.buscar(trx, id, bloquear);
    if (!orden || !(await this.laVe(trx, acceso, orden))) {
      throw new RecursoNoEncontrado('orden_compra', id);
    }
    return orden;
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
  }

  private async vistas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    ordenes: OrdenVisible[],
  ): Promise<VistaOrden[]> {
    if (ordenes.length === 0) return [];
    const proveedores = new Map(
      (
        await this.proveedores.varios(
          trx,
          ordenes.map((o) => o.proveedorId),
        )
      ).map((p) => [p.id, p]),
    );
    const personas = await this.directorio.integrantes(trx);
    const editar = gestionaCompras(acceso, 'editar');
    const eliminar = gestionaCompras(acceso, 'eliminar');
    const recibe = this.recibe(acceso);
    return ordenes.map((o) => ({
      id: o.id,
      codigo: o.codigo,
      estado: o.estado,
      solicitud: { id: o.solicitudId, codigo: o.solicitudCodigo },
      proveedor: {
        id: o.proveedorId,
        nombre: proveedores.get(o.proveedorId)?.razonSocial ?? '',
        identificador: proveedores.get(o.proveedorId)?.identificador ?? '',
      },
      moneda: o.moneda,
      tipoCambio: o.tipoCambio,
      total: o.total,
      totalBase: o.totalBase,
      observaciones: o.observaciones,
      motivo: o.motivo,
      emitidaEn: o.emitidaEn,
      fechaCreacion: o.fechaCreacion,
      creadoPor: { id: o.creadoPor, nombre: personas.get(o.creadoPor)?.nombre ?? '' },
      version: o.version,
      lineas: o.lineas.map((l) => ({
        ...l,
        total: totalDeLinea(l.cantidad, l.precio, l.tasa),
        porRecibir: porRecibir(l),
      })),
      acciones: {
        editar: editar && o.estado === 'Borrador',
        emitir: editar && o.estado === 'Borrador',
        anular: eliminar && sePuedeAnular(o),
        cerrar: eliminar && o.estado === 'Recibida parcial',
        recibir: recibe && ORDENES_POR_RECIBIR.includes(o.estado),
      },
    }));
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
        entidad: 'orden_compra',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
