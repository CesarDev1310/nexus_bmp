/** HU-029: movimientos, existencias, kardex y aviso de stock mínimo. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Conflicto, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { idempotente } from '../../../shared/idempotencia';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { NotificacionesService } from '../../notificaciones';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import {
  cantidad,
  comparar,
  type Efecto,
  efectos,
  esCero,
  INVERSO,
  opuesta,
  type Sentido,
  type TipoMovimiento,
} from '../domain/existencias';
import {
  type Almacen,
  type Asiento,
  type Existencia,
  type FiltroExistencias,
  type FiltroMovimientos,
  type Producto,
  RepositorioInventario,
  type Saldo,
} from './repositorio-inventario';

export interface DatosMovimiento {
  tipo: TipoMovimiento;
  productoId: string;
  almacenId: string;
  destinoId: string | null;
  cantidad: string;
  /** Solo en los ajustes. */
  sentido: Sentido | null;
  motivo: string;
}

export interface VistaAsiento extends Asiento {
  responsable: string;
  /** Ni una reversión ni un movimiento ya revertido se vuelven a revertir. */
  reversible: boolean;
}

export interface Entrada {
  empresaId: string;
  usuarioId: string;
  productoId: string;
  almacenId: string;
  cantidad: string;
  motivo: string;
}

interface Operacion {
  empresaId: string;
  usuarioId: string;
  producto: Producto;
  tipo: TipoMovimiento;
  motivo: string;
  efectos: Efecto[];
  revierteId: string | null;
}

@Injectable()
export class MovimientosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioInventario,
    private readonly accesos: AccesosService,
    private readonly directorio: DirectorioService,
    private readonly organizacion: ProcesosDeOrganizacion,
    private readonly empresas: RepositorioEmpresas,
    private readonly notificaciones: NotificacionesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.organizacion.alExportarDatos(async (trx, usuarioId) => ({
      titulo: 'Movimientos de inventario registrados',
      filas: [
        ['Producto', 'Tipo', 'Motivo', 'Fecha'],
        ...(await this.repositorio.registradosPor(trx, usuarioId)).map((m) => [
          m.producto,
          m.tipo,
          m.motivo,
          m.fecha.toISOString(),
        ]),
      ],
    }));
  }

  existencias(
    acceso: ContextoAcceso,
    filtro: FiltroExistencias,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Existencia>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) =>
      pagina(
        await this.repositorio.existencias(trx, filtro, consulta.tamano, desplazamiento(consulta)),
        await this.repositorio.contarExistencias(trx, filtro),
        consulta,
      ),
    );
  }

  kardex(
    acceso: ContextoAcceso,
    filtro: Omit<FiltroMovimientos, 'zonaHoraria'>,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaAsiento>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const empresa = await this.empresas.detalle(trx, acceso.empresaId);
      const completo = { ...filtro, zonaHoraria: empresa!.zonaHoraria };
      const asientos = await this.repositorio.kardex(
        trx,
        completo,
        consulta.tamano,
        desplazamiento(consulta),
      );
      const personas = await this.directorio.integrantes(
        trx,
        asientos.map((a) => a.responsableId),
      );
      return pagina(
        asientos.map((a) => ({
          ...a,
          responsable: personas.get(a.responsableId)?.nombre ?? '',
          reversible: !a.revertido && !a.revierteId,
        })),
        await this.repositorio.contarMovimientos(trx, completo),
        consulta,
      );
    });
  }

  registrar(
    acceso: ContextoAcceso,
    datos: DatosMovimiento,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['movimiento', datos],
      ahora: this.reloj.ahora(),
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const transferencia = datos.tipo === 'transferencia';
        if (transferencia && (!datos.destinoId || datos.destinoId === datos.almacenId)) {
          throw new ErrorValidacion('Elija un almacén de destino distinto.', 'destinoId');
        }
        if (datos.tipo === 'ajuste' && !datos.sentido) {
          throw new ErrorValidacion('Indique si el ajuste aumenta o disminuye.', 'sentido');
        }
        const producto = await this.productoActivo(trx, datos.productoId);
        await this.almacenActivo(trx, datos.almacenId, 'almacenId');
        if (transferencia) await this.almacenActivo(trx, datos.destinoId!, 'destinoId');
        const valor = this.leerCantidad(producto, datos.cantidad);
        const operacionId = await this.ejecutar(trx, {
          empresaId,
          usuarioId,
          producto,
          tipo: datos.tipo,
          motivo: datos.motivo,
          efectos: efectos(
            datos.tipo,
            valor,
            datos.almacenId,
            transferencia ? datos.destinoId : null,
            datos.sentido,
          ),
          revierteId: null,
        });
        await this.auditar(trx, acceso, operacionId, origen, `${datos.tipo} de ${producto.sku}`);
        return operacionId;
      }),
    );
  }

  /** CA4: el movimiento no se edita; se registra el inverso, una sola vez. */
  revertir(
    acceso: ContextoAcceso,
    movimientoId: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    return this.db.enEmpresa(empresaId, async (trx) => {
      const filas = await this.repositorio.operacionDe(trx, movimientoId);
      if (filas.length === 0) throw new RecursoNoEncontrado('movimiento', movimientoId);
      const [primera] = filas;
      if (primera.revierteId) {
        throw new Conflicto('NO_REVERSIBLE', 'Una reversión no se revierte.');
      }
      if (await this.repositorio.revertida(trx, primera.operacionId)) {
        throw new Conflicto('NO_REVERSIBLE', 'El movimiento ya fue revertido.');
      }
      const producto = await this.productoActivo(trx, primera.productoId);
      for (const fila of filas) await this.almacenActivo(trx, fila.almacenId, 'almacenId');
      const operacionId = await this.ejecutar(trx, {
        empresaId,
        usuarioId,
        producto,
        tipo: INVERSO[primera.tipo],
        motivo,
        efectos: filas.map((f) => ({
          almacenId: f.almacenId,
          otroAlmacenId: f.otroAlmacenId,
          cantidad: opuesta(f.cantidad),
        })),
        revierteId: primera.operacionId,
      });
      await this.auditar(trx, acceso, operacionId, origen, `reversión de ${producto.sku}`);
      return operacionId;
    });
  }

  /**
   * Entrada que genera otro módulo dentro de su transacción (HU-027 CA2). El módulo que llama
   * responde de que ocurra una sola vez.
   */
  async ingresar(trx: Transaccion, entrada: Entrada): Promise<void> {
    const producto = await this.productoActivo(trx, entrada.productoId);
    await this.almacenActivo(trx, entrada.almacenId, 'almacenId');
    const valor = this.leerCantidad(producto, entrada.cantidad);
    await this.ejecutar(trx, {
      empresaId: entrada.empresaId,
      usuarioId: entrada.usuarioId,
      producto,
      tipo: 'entrada',
      motivo: entrada.motivo,
      efectos: efectos('entrada', valor, entrada.almacenId, null, null),
      revierteId: null,
    });
  }

  /** CA5: avisa al cruzar al mínimo y no repite hasta que el saldo se recupere. */
  async revisarMinimo(
    trx: Transaccion,
    empresaId: string,
    producto: Producto,
    almacen: Almacen,
    saldo: Saldo,
    hecho: (string | number)[],
  ): Promise<void> {
    const bajo = saldo.minimo !== null && comparar(saldo.cantidad, saldo.minimo) <= 0;
    if (bajo === saldo.alertado) return;
    await this.repositorio.marcarAlerta(trx, producto.id, almacen.id, bajo);
    if (!bajo) return;
    await this.notificaciones.notificar(trx, {
      empresaId,
      destinatarios: await this.responsables(trx),
      tipo: 'stock_minimo',
      claveEvento: ['stock', producto.id, almacen.id, ...hecho].join(':'),
      titulo: `Stock mínimo: ${producto.nombre} en ${almacen.nombre}`.slice(0, 200),
      asunto: 'Stock mínimo alcanzado',
      enlace: '/inventario?bajoMinimo=true',
      correo: { codigo: producto.sku, tipoSolicitud: 'Stock mínimo', estado: 'En el mínimo' },
    });
  }

  /** Los Responsables de almacén; si no hay ninguno activo, quienes administran la empresa. */
  private async responsables(trx: Transaccion): Promise<string[]> {
    const conRol = [...(await this.accesos.asignaciones(trx))]
      .filter(([, roles]) => roles.some((r) => r.clave === 'almacen'))
      .map(([usuarioId]) => usuarioId);
    const activos = await this.accesos.elegibles(trx, conRol);
    return activos.size > 0 ? [...activos] : this.accesos.administradores(trx);
  }

  private async ejecutar(trx: Transaccion, op: Operacion): Promise<string> {
    const operacionId = randomUUID();
    for (const efecto of op.efectos) {
      const saldo = await this.repositorio.aplicar(
        trx,
        op.empresaId,
        op.producto.id,
        efecto.almacenId,
        efecto.cantidad,
      );
      if (!saldo) {
        throw new Conflicto('STOCK_INSUFICIENTE', 'No hay existencias suficientes.', 'cantidad');
      }
      await this.repositorio.anotar(trx, op.empresaId, {
        id: randomUUID(),
        operacionId,
        productoId: op.producto.id,
        almacenId: efecto.almacenId,
        otroAlmacenId: efecto.otroAlmacenId,
        tipo: op.tipo,
        cantidad: efecto.cantidad,
        saldo: saldo.cantidad,
        motivo: op.motivo,
        responsableId: op.usuarioId,
        revierteId: op.revierteId,
        fecha: this.reloj.ahora(),
      });
      const almacen = (await this.repositorio.almacen(trx, efecto.almacenId))!;
      await this.revisarMinimo(trx, op.empresaId, op.producto, almacen, saldo, [operacionId]);
    }
    return operacionId;
  }

  private leerCantidad(producto: Producto, texto: string): string {
    const valor = cantidad(texto, producto.decimales);
    if (valor === null || esCero(valor)) {
      throw new ErrorValidacion(
        producto.decimales === 0
          ? 'Ingrese una cantidad entera mayor que 0.'
          : `Ingrese una cantidad mayor que 0 con hasta ${producto.decimales} decimales.`,
        'cantidad',
      );
    }
    return valor;
  }

  private async productoActivo(trx: Transaccion, id: string): Promise<Producto> {
    const producto = await this.repositorio.producto(trx, id);
    if (!producto?.activo) throw new ErrorValidacion('Elija un producto activo.', 'productoId');
    return producto;
  }

  private async almacenActivo(trx: Transaccion, id: string, campo: string): Promise<void> {
    if (!(await this.repositorio.almacen(trx, id))?.activo) {
      throw new ErrorValidacion('Elija un almacén activo.', campo);
    }
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    origen: OrigenPeticion,
    descripcion: string,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion: 'inventario.movimiento',
        entidad: 'movimiento',
        entidadId: id,
        resultado: 'exito',
        detalle: { movimiento: descripcion },
      },
      origen,
    );
  }
}
