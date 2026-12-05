/** HU-057: cierre de solicitudes atendidas y cambios posteriores. */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { AccesoDenegado, ConflictoVersion, ErrorValidacion } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import {
  type Accion,
  AuditoriaService,
  type Cambio,
  type Detalle,
  diferencias,
} from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { resumenImportes, validarEnvio, type Valores, valoresDeBorrador } from '../domain/campos';
import { esDeGastos, cambiosDeContenido, type Evento, puedeCerrarse } from '../domain/solicitud';
import { puedeCerrar, PermisosSolicitudService } from './permisos.service';
import { RepositorioSolicitudes, RepositorioTipos } from './repositorios';
import { estadoNoPermite, noAplicaAUnGasto } from './solicitudes.service';

@Injectable()
export class CierreService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly permisos: PermisosSolicitudService,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** CA1: solo Aprobada o Rechazada. */
  cerrar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud } = await this.permisos.cargar(trx, acceso, id, true);
      if (!puedeCerrar(acceso)) throw new AccesoDenegado('solicitud', id);
      const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
      if (esDeGastos(tipo?.sistema)) throw noAplicaAUnGasto();
      if (!puedeCerrarse(solicitud.estado)) throw estadoNoPermite(solicitud.estado);
      if (solicitud.version !== version) throw new ConflictoVersion();
      await this.repositorio.actualizar(trx, solicitud, { estado: 'Cerrada' }, this.reloj.ahora());
      await this.anotar(trx, acceso, id, { tipo: 'cierre', ronda: solicitud.ronda });
      await this.auditar(
        trx,
        acceso,
        'solicitud.cierre',
        id,
        diferencias({ estado: solicitud.estado }, { estado: 'Cerrada' }, ['estado']),
        origen,
      );
    });
  }

  /** CA2 y CA3: con permiso especial y motivo. Las decisiones y el historial no se tocan. */
  modificar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: { asunto: string; valores: Valores; motivo: string },
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud } = await this.permisos.cargar(trx, acceso, id, true);
      if (!acceso.efectivos.especiales.has('solicitudes.modificar_cerradas')) {
        throw new AccesoDenegado('solicitud', id);
      }
      if (solicitud.estado !== 'Cerrada') throw estadoNoPermite(solicitud.estado);
      if (solicitud.version !== version) throw new ConflictoVersion();

      const formulario = await this.tipos.formulario(
        trx,
        solicitud.tipoId,
        solicitud.tipoVersion as number,
      );
      const empresa = await this.empresas.detalle(trx, acceso.empresaId);
      const aceptados = valoresDeBorrador(datos.valores);
      if (!aceptados) throw new ErrorValidacion('Los valores no son válidos.', 'valores');
      const resultado = validarEnvio(formulario.campos, aceptados, empresa?.moneda ?? 'PEN');
      if ('campo' in resultado) throw new ErrorValidacion(resultado.mensaje, resultado.campo);

      const cambios = cambiosDeContenido(
        formulario.campos,
        { asunto: solicitud.asunto, valores: solicitud.valores, adjuntos: [] },
        { asunto: datos.asunto, valores: resultado.valores, adjuntos: [] },
      );
      if (cambios.length === 0) throw new ErrorValidacion('No hay ningún cambio.', 'valores');
      const { principal, conImportes } = resumenImportes(formulario.campos, resultado.valores);
      await this.repositorio.actualizar(
        trx,
        solicitud,
        {
          asunto: datos.asunto,
          valores: resultado.valores,
          importe: principal?.monto ?? null,
          moneda: principal?.moneda ?? null,
          tipoCambio: principal?.tipoCambio ?? null,
          conImportes,
        },
        this.reloj.ahora(),
      );
      await this.anotar(trx, acceso, id, {
        tipo: 'modificacion_cerrada',
        ronda: solicitud.ronda,
        comentario: datos.motivo,
        detalle: { cambios: cambios.map((c) => c.campo) },
      });
      await this.auditar(trx, acceso, 'solicitud.modificacion_cerrada', id, cambios, origen, {
        motivo: datos.motivo,
      });
    });
  }

  private anotar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    evento: Pick<Evento, 'tipo' | 'ronda'> & Partial<Pick<Evento, 'comentario' | 'detalle'>>,
  ): Promise<void> {
    return this.repositorio.anotar(trx, acceso.empresaId, id, {
      usuarioId: acceso.usuarioId,
      fecha: this.reloj.ahora(),
      etapa: null,
      comentario: null,
      detalle: {},
      ...evento,
    });
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    cambios: Cambio[],
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'solicitud',
        entidadId: id,
        resultado: 'exito',
        cambios,
        detalle,
      },
      origen,
    );
  }
}
