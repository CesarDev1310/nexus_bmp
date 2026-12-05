/** HU-026: pedir cotizaciones por proveedor, compararlas y elegir una. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { centimos, decimal, importeEnBase } from '../../../shared/dinero';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import { idempotente } from '../../../shared/idempotencia';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { DocumentosService } from '../../documentos';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { type SolicitudDeCompra, SolicitudesDeCompraService } from '../../solicitudes';
import { comparar, type Cotizacion, exigeJustificacion, vencida } from '../domain/cotizacion';
import { gestionaCompras } from './proveedores.service';
import { RepositorioCotizaciones, RepositorioProveedores } from './repositorios';

export interface DatosRespuesta {
  precio: string;
  moneda: string;
  tipoCambio?: string;
  plazoDias: number;
  condiciones: string;
  /** `AAAA-MM-DD`. */
  vigenteHasta: string;
}

export interface SolicitudCotizable {
  id: string;
  codigo: string;
  asunto: string;
}

export interface VistaCotizacion extends Omit<
  Cotizacion,
  'solicitudId' | 'proveedorId' | 'creadoPor'
> {
  proveedor: { id: string; nombre: string };
  vencida: boolean;
  adjuntos: number;
  menorPrecio: boolean;
  menorPlazo: boolean;
  /** Elegirla obliga a explicar por qué. */
  exigeJustificacion: boolean;
  acciones: { registrar: boolean; elegir: boolean };
}

export interface ComparacionCotizaciones {
  solicitud: SolicitudCotizable & { estado: string; areaId: string | null };
  monedaBase: string;
  comparable: boolean;
  puedeSolicitar: boolean;
  cotizaciones: VistaCotizacion[];
}

const estadoCambiado = () =>
  new Conflicto('ESTADO_CAMBIADO', 'El estado de la cotización ya no admite esta acción.');

@Injectable()
export class CotizacionesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioCotizaciones,
    private readonly proveedores: RepositorioProveedores,
    private readonly compras: SolicitudesDeCompraService,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly documentos: DocumentosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    // CA1: el adjunto de la cotización hereda la visibilidad de su solicitud de compra.
    this.documentos.registrarEntidad('cotizacion', async (trx, acceso, id) => {
      const cotizacion = await this.repositorio.buscar(trx, id);
      if (!cotizacion) return null;
      const solicitud = await this.compras.buscar(trx, cotizacion.solicitudId);
      if (!solicitud || !(await this.laVe(trx, acceso, solicitud))) return null;
      return { areaId: solicitud.areaId, editable: cotizacion.estado !== 'Elegida' };
    });
  }

  /** Las solicitudes de compra aprobadas: sobre ellas se cotiza. */
  solicitudes(acceso: ContextoAcceso): Promise<SolicitudCotizable[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibles: SolicitudCotizable[] = [];
      for (const solicitud of await this.compras.aprobadas(trx)) {
        if (await this.laVe(trx, acceso, solicitud)) {
          const { id, codigo, asunto } = solicitud;
          visibles.push({ id, codigo, asunto });
        }
      }
      return visibles;
    });
  }

  deSolicitud(acceso: ContextoAcceso, solicitudId: string): Promise<ComparacionCotizaciones> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const solicitud = await this.visible(trx, acceso, solicitudId);
      const empresa = await this.empresa(trx, acceso.empresaId);
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      const todas = await this.repositorio.deSolicitud(trx, solicitudId);
      const { comparable, menorPrecio, menorPlazo } = comparar(todas, hoy);
      const proveedores = new Map(
        (
          await this.proveedores.varios(
            trx,
            todas.map((c) => c.proveedorId),
          )
        ).map((p) => [p.id, p.razonSocial]),
      );
      const aprobada = solicitud.estado === 'Aprobada';
      const edita = aprobada && gestionaCompras(acceso, 'editar');
      const cotizaciones: VistaCotizacion[] = [];
      for (const c of todas) {
        const { solicitudId: dueña, proveedorId, creadoPor, ...datos } = c;
        void dueña;
        void creadoPor;
        const caducada = vencida(c, hoy);
        cotizaciones.push({
          ...datos,
          proveedor: { id: proveedorId, nombre: proveedores.get(proveedorId) ?? '' },
          vencida: caducada,
          adjuntos: await this.documentos.contarDeEntidad(trx, 'cotizacion', c.id),
          menorPrecio: menorPrecio.has(c.id),
          menorPlazo: menorPlazo.has(c.id),
          exigeJustificacion: c.estado === 'Recibida' && exigeJustificacion(c, todas, hoy),
          acciones: {
            registrar: edita && c.estado !== 'Elegida',
            elegir: edita && c.estado === 'Recibida' && !caducada,
          },
        });
      }
      const { id, codigo, asunto, estado, areaId } = solicitud;
      return {
        solicitud: { id, codigo, asunto, estado, areaId },
        monedaBase: empresa.moneda,
        comparable,
        puedeSolicitar: aprobada && gestionaCompras(acceso, 'crear'),
        cotizaciones,
      };
    });
  }

  solicitar(
    acceso: ContextoAcceso,
    solicitudId: string,
    proveedorId: string,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigir(acceso, 'crear');
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const contenido = ['cotizacion', solicitudId, proveedorId];
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, { empresaId, usuarioId, clave, contenido, ahora }, async () => {
        await this.aprobada(trx, acceso, solicitudId);
        const proveedor = await this.proveedores.buscar(trx, proveedorId);
        if (!proveedor?.activo) {
          throw new ErrorValidacion('Elija un proveedor activo.', 'proveedorId');
        }
        const id = randomUUID();
        const nueva = await this.repositorio.insertar(trx, empresaId, {
          id,
          solicitudId,
          proveedorId,
          estado: 'Solicitada',
          precio: null,
          moneda: null,
          tipoCambio: null,
          precioBase: null,
          plazoDias: null,
          condiciones: '',
          vigenteHasta: null,
          justificacion: null,
          solicitadaEn: ahora,
          creadoPor: usuarioId,
          version: 1,
        });
        if (!nueva) {
          throw new Conflicto(
            'COTIZACION_EXISTENTE',
            'Ya hay una cotización de ese proveedor para la solicitud.',
            'proveedorId',
          );
        }
        await this.auditar(trx, acceso, 'cotizacion.solicitud', id, origen, {
          proveedor: proveedor.razonSocial,
        });
        return id;
      }),
    );
  }

  /** CA1: lo que respondió el proveedor. */
  registrar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosRespuesta,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const cotizacion = await this.paraCambiar(trx, acceso, id);
      if (cotizacion.estado === 'Elegida') throw estadoCambiado();
      if (cotizacion.version !== version) throw new ConflictoVersion();
      const empresa = await this.empresa(trx, acceso.empresaId);
      const precio = decimal(datos.precio, 2);
      if (precio === null || centimos(precio) <= 0n) {
        throw new ErrorValidacion('El precio es mayor que 0.', 'precio');
      }
      if (!Intl.supportedValuesOf('currency').includes(datos.moneda)) {
        throw new ErrorValidacion('Use un código de moneda ISO 4217.', 'moneda');
      }
      let tipoCambio: string | null = null;
      if (datos.moneda !== empresa.moneda) {
        tipoCambio = decimal(datos.tipoCambio ?? null, 6);
        if (tipoCambio === null || Number(tipoCambio) <= 0) {
          throw new ErrorValidacion('Indique un tipo de cambio mayor que 0.', 'tipoCambio');
        }
      }
      const precioBase = importeEnBase(precio, datos.moneda, tipoCambio, empresa.moneda) as string;
      if (centimos(precioBase) >= 10n ** 18n) {
        throw new ErrorValidacion('El precio es demasiado grande.', 'precio');
      }
      await this.repositorio.actualizar(
        trx,
        id,
        {
          estado: 'Recibida',
          precio,
          moneda: datos.moneda,
          tipoCambio,
          precioBase,
          plazoDias: datos.plazoDias,
          condiciones: datos.condiciones,
          vigenteHasta: datos.vigenteHasta,
        },
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(trx, acceso, 'cotizacion.registro', id, origen, {
        precio: `${datos.moneda} ${precio}`,
      });
    });
  }

  /** CA3: la vencida no se elige y la que no es la más barata se justifica. */
  elegir(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    justificacion: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const cotizacion = await this.paraCambiar(trx, acceso, id);
      if (cotizacion.estado !== 'Recibida') throw estadoCambiado();
      if (cotizacion.version !== version) throw new ConflictoVersion();
      const empresa = await this.empresa(trx, acceso.empresaId);
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      if (vencida(cotizacion, hoy)) {
        throw new Conflicto('COTIZACION_VENCIDA', 'La cotización está vencida.');
      }
      if ((await this.documentos.contarDeEntidad(trx, 'cotizacion', id)) === 0) {
        throw new Conflicto('FALTA_ADJUNTO', 'Adjunte la cotización antes de elegirla.');
      }
      const todas = await this.repositorio.deSolicitud(trx, cotizacion.solicitudId);
      const motivo = justificacion.trim();
      if (!motivo && exigeJustificacion(cotizacion, todas, hoy)) {
        throw new ErrorValidacion(
          'Hay una cotización más barata: explique por qué elige esta.',
          'justificacion',
        );
      }
      const ahora = this.reloj.ahora();
      const anterior = todas.find((c) => c.estado === 'Elegida');
      if (anterior) {
        await this.repositorio.actualizar(
          trx,
          anterior.id,
          { estado: 'Recibida', justificacion: null },
          acceso.usuarioId,
          ahora,
        );
      }
      await this.repositorio.actualizar(
        trx,
        id,
        { estado: 'Elegida', justificacion: motivo || null },
        acceso.usuarioId,
        ahora,
      );
      await this.auditar(trx, acceso, 'cotizacion.eleccion', id, origen, {
        precio: `${cotizacion.moneda} ${cotizacion.precio}`,
        justificacion: motivo,
      });
    });
  }

  /** Bloquea la solicitud: dos elecciones a la vez no pueden dejar dos elegidas. */
  private async paraCambiar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
  ): Promise<Cotizacion> {
    const previa = await this.repositorio.buscar(trx, id);
    if (!previa) throw new RecursoNoEncontrado('cotizacion', id);
    await this.aprobada(trx, acceso, previa.solicitudId);
    return (await this.repositorio.buscar(trx, id)) as Cotizacion;
  }

  private async aprobada(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitudId: string,
  ): Promise<void> {
    const solicitud = await this.visible(trx, acceso, solicitudId, true);
    if (solicitud.estado !== 'Aprobada') {
      throw new Conflicto(
        'SOLICITUD_NO_APROBADA',
        'Solo se cotizan solicitudes de compra aprobadas.',
      );
    }
  }

  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitudId: string,
    bloquear = false,
  ): Promise<SolicitudDeCompra> {
    const solicitud = await this.compras.buscar(trx, solicitudId, bloquear);
    if (!solicitud || !(await this.laVe(trx, acceso, solicitud))) {
      throw new RecursoNoEncontrado('solicitud', solicitudId);
    }
    return solicitud;
  }

  private async laVe(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitud: SolicitudDeCompra,
  ): Promise<boolean> {
    const alcance = acceso.efectivos.permisos.get('compras.consultar');
    if (!alcance) return false;
    if (alcance === 'empresa' || solicitud.solicitanteId === acceso.usuarioId) return true;
    return (
      alcance === 'area' &&
      (await this.directorio.areasVisibles(trx, acceso.usuarioId)).includes(solicitud.areaId ?? '')
    );
  }

  private exigir(acceso: ContextoAcceso, operacion: Operacion): void {
    if (!gestionaCompras(acceso, operacion)) throw new AccesoDenegado('cotizacion');
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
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
        entidad: 'cotizacion',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
