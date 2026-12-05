/** HU-018, HU-055 y HU-056: lo que hace el solicitante. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
} from '../../../shared/errores';
import { esUuid } from '../../../shared/clave-tenant';
import { idempotente } from '../../../shared/idempotencia';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio } from '../../auditoria';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import { CentrosService, DirectorioService } from '../../organizacion';
import { resumenImportes, validarEnvio, type Valores, valoresDeBorrador } from '../domain/campos';
import { conTotal } from '../domain/compra';
import { importeEnBase } from '../../../shared/dinero';
import { anioEn, codigo, elegirRuta, etapasDeRuta } from '../domain/flujo';
import {
  type Adjunto,
  cambiosDe,
  cambiosDeContenido,
  type Contenido,
  editable,
  type EstadoSolicitud,
  type Evento,
  type Formulario,
  type Solicitud,
  type Sistema,
  type TipoSolicitud,
} from '../domain/solicitud';
import { EtapasService } from './etapas.service';
import { TiposDeSistema } from './tipos-de-sistema';
import { type Permitido, PermisosSolicitudService } from './permisos.service';
import { RepositorioAdjuntos, RepositorioSolicitudes, RepositorioTipos } from './repositorios';

export interface Borrador {
  asunto?: string;
  valores?: Valores;
}

export const noAplicaAUnGasto = () =>
  new Conflicto('NO_APLICA_A_UN_GASTO', 'Esta acción no existe para un gasto.');

export const estadoNoPermite = (estado: EstadoSolicitud) =>
  new Conflicto('ESTADO_CAMBIADO', `La solicitud está en estado ${estado}. Vuelva a cargarla.`);

@Injectable()
export class SolicitudesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly adjuntos: RepositorioAdjuntos,
    private readonly permisos: PermisosSolicitudService,
    private readonly etapas: EtapasService,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly centros: CentrosService,
    private readonly auditoria: AuditoriaService,
    private readonly sistemas: TiposDeSistema,
  ) {}

  crear(
    acceso: ContextoAcceso,
    tipoId: string,
    borrador: Borrador,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['crear', tipoId, borrador.asunto ?? '', borrador.valores ?? {}],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const tipo = await this.tipos.buscar(trx, tipoId);
        if (!tipo) throw new ErrorValidacion('El tipo de solicitud no existe.', 'tipoId');
        if (!tipo.activo) {
          throw new Conflicto(
            'TIPO_DESACTIVADO',
            'Este tipo ya no admite solicitudes nuevas.',
            'tipoId',
          );
        }
        this.exigirSistema(acceso, tipo);
        const id = randomUUID();
        await this.repositorio.insertar(trx, empresaId, {
          id,
          codigo: null,
          tipoId,
          tipoVersion: null,
          flujoVersion: null,
          ruta: null,
          solicitanteId: usuarioId,
          areaId: null,
          centroCostoId: null,
          estado: 'Borrador',
          asunto: borrador.asunto ?? '',
          valores: this.deBorrador(borrador.valores ?? {}),
          importe: null,
          moneda: null,
          tipoCambio: null,
          conImportes: false,
          ronda: 0,
          etapaActual: null,
          enviado: null,
          fechaCreacion: ahora,
          fechaEnvio: null,
          fechaActualizacion: ahora,
          version: 1,
        });
        await this.anotar(trx, acceso, id, { tipo: 'creacion', ronda: 0 });
        await this.auditar(trx, acceso, 'solicitud.creacion', id, origen);
        return id;
      }),
    );
  }

  /** CA7: autoguardado de un borrador o de una observada, sin enviarlo. */
  guardar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    borrador: Required<Borrador>,
  ): Promise<number> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud } = await this.propia(trx, acceso, id);
      if (!editable(solicitud.estado)) throw estadoNoPermite(solicitud.estado);
      if (solicitud.version !== version) throw new ConflictoVersion();
      const guardada = await this.repositorio.actualizar(
        trx,
        solicitud,
        { asunto: borrador.asunto, valores: this.deBorrador(borrador.valores) },
        this.reloj.ahora(),
      );
      return guardada.version;
    });
  }

  enviar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<{ codigo: string }> {
    const { empresaId, usuarioId } = acceso;
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['enviar', id, version],
      ahora: this.reloj.ahora(),
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const { solicitud } = await this.propia(trx, acceso, id);
        await this.exigirLibre(trx, solicitud);
        if (solicitud.estado !== 'Borrador') throw estadoNoPermite(solicitud.estado);
        if (solicitud.version !== version) throw new ConflictoVersion();

        const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
        if (!tipo || tipo.flujoActual === null) {
          throw new ErrorValidacion('El tipo no tiene un flujo de aprobación activo.', 'flujo');
        }
        this.exigirSistema(acceso, tipo);
        const formulario = await this.tipos.formulario(trx, tipo.id, tipo.versionActual);
        const empresa = await this.empresa(trx, empresaId);
        const completo = await this.completo(trx, solicitud, formulario, empresa, tipo.sistema);
        const centro =
          tipo.sistema === 'compra' ? await this.centro(trx, completo.valores, null) : null;
        if (tipo.sistema) {
          await this.sistemas.enviada(trx, tipo.sistema, {
            valores: completo.valores,
            anteriores: null,
            zonaHoraria: empresa.zonaHoraria,
          });
        }

        const ahora = this.reloj.ahora();
        // Un gasto que ya viajó en una rendición conserva su código.
        const asignado = solicitud.codigo ?? (await this.numero(trx, empresa, empresaId));
        const persona = (await this.directorio.integrantes(trx, [usuarioId])).get(usuarioId);
        // Sin área propia, la compra se enruta por la del centro de costo.
        const areaId = persona?.areaId ?? centro?.areaId ?? null;
        const ruta = await this.ruta(trx, tipo.id, tipo.flujoActual, areaId, completo, empresa);
        const enviada = await this.repositorio.actualizar(
          trx,
          solicitud,
          {
            ...completo,
            codigo: asignado,
            tipoVersion: tipo.versionActual,
            flujoVersion: tipo.flujoActual,
            ruta,
            areaId,
            centroCostoId: centro?.id ?? null,
            estado: 'En revisión',
            ronda: 1,
            etapaActual: 1,
            fechaEnvio: ahora,
          },
          ahora,
        );
        await this.adjuntos.marcarEnviados(trx, id);
        await this.anotar(trx, acceso, id, { tipo: 'envio', ronda: 1 });
        await this.iniciarEtapa(trx, empresaId, enviada, 1, 1);
        await this.auditar(trx, acceso, 'solicitud.envio', id, origen);
        return { codigo: asignado };
      }),
    );
  }

  /** HU-055: con cambios reinicia el flujo; solo con respuesta vuelve a quien observó. */
  reenviar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    respuesta: string | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    const { empresaId } = acceso;
    return this.db.enEmpresa(empresaId, async (trx) => {
      const { solicitud } = await this.propia(trx, acceso, id);
      await this.exigirLibre(trx, solicitud);
      if (solicitud.estado !== 'Observada') throw estadoNoPermite(solicitud.estado);
      if (solicitud.version !== version) throw new ConflictoVersion();

      // CA1: el formulario del primer envío, aunque el tipo haya cambiado.
      const formulario = await this.tipos.formulario(
        trx,
        solicitud.tipoId,
        solicitud.tipoVersion as number,
      );
      const empresa = await this.empresa(trx, empresaId);
      const sistema = (await this.tipos.buscar(trx, solicitud.tipoId))?.sistema ?? null;
      const completo = await this.completo(trx, solicitud, formulario, empresa, sistema);
      if (sistema) {
        await this.sistemas.enviada(trx, sistema, {
          valores: completo.valores,
          anteriores: solicitud.enviado?.valores ?? null,
          zonaHoraria: empresa.zonaHoraria,
        });
      }
      const cambios = cambiosDe(
        formulario.campos,
        solicitud.enviado as Contenido,
        completo.enviado,
      );
      if (cambios.length === 0 && !respuesta) {
        throw new ErrorValidacion('Si no cambia nada, responda a la observación.', 'respuesta');
      }
      const ronda = cambios.length > 0 ? solicitud.ronda + 1 : solicitud.ronda;
      const numero = cambios.length > 0 ? 1 : (solicitud.etapaActual as number);
      const ahora = this.reloj.ahora();
      // Si el contenido cambió, la ronda nueva puede seguir otra ruta (HU-060).
      const ruta =
        cambios.length > 0
          ? await this.ruta(
              trx,
              solicitud.tipoId,
              solicitud.flujoVersion as number,
              solicitud.areaId,
              completo,
              empresa,
            )
          : solicitud.ruta;
      const centroCostoId = solicitud.centroCostoId
        ? (await this.centro(trx, completo.valores, solicitud.centroCostoId)).id
        : null;
      const reenviada = await this.repositorio.actualizar(
        trx,
        solicitud,
        { ...completo, centroCostoId, ruta, estado: 'En revisión', ronda, etapaActual: numero },
        ahora,
      );
      await this.adjuntos.marcarEnviados(trx, id);
      await this.anotar(trx, acceso, id, {
        tipo: 'reenvio',
        ronda,
        comentario: respuesta || null,
        detalle: { cambios },
      });
      await this.iniciarEtapa(trx, empresaId, reenviada, ronda, numero);
      const anterior = solicitud.enviado as Contenido;
      await this.auditar(
        trx,
        acceso,
        'solicitud.reenvio',
        id,
        origen,
        cambiosDeContenido(formulario.campos, anterior, completo.enviado),
      );
    });
  }

  cancelar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    motivo: string | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { solicitud } = await this.propia(trx, acceso, id);
      await this.exigirLibre(trx, solicitud);
      if (!editable(solicitud.estado)) throw estadoNoPermite(solicitud.estado);
      if (solicitud.version !== version) throw new ConflictoVersion();
      if (solicitud.codigo && !motivo) {
        throw new ErrorValidacion('Indique el motivo de la cancelación.', 'motivo');
      }
      await this.repositorio.actualizar(
        trx,
        solicitud,
        { estado: 'Cancelada' },
        this.reloj.ahora(),
      );
      await this.anotar(trx, acceso, id, {
        tipo: 'cancelacion',
        ronda: solicitud.ronda,
        comentario: motivo || null,
      });
      await this.auditar(trx, acceso, 'solicitud.cancelacion', id, origen);
    });
  }

  /**
   * HU-032 CA1: lo que se exigiría para enviar este gasto, sin enviarlo. Lo pide la rendición
   * que lo incluye.
   */
  /** Para quien configura algo que luego creará solicitudes de ese tipo. */
  async tipoVigente(trx: Transaccion, tipoId: string): Promise<boolean> {
    return (await this.tipos.buscar(trx, tipoId))?.activo === true;
  }

  async revisarGasto(trx: Transaccion, empresaId: string, solicitud: Solicitud) {
    const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
    if (tipo?.sistema !== 'gasto') throw new ErrorValidacion('No es un gasto.', 'gastos');
    const version = solicitud.tipoVersion ?? tipo.versionActual;
    const formulario = await this.tipos.formulario(trx, tipo.id, version);
    const empresa = await this.empresa(trx, empresaId);
    const completo = await this.completo(trx, solicitud, formulario, empresa, 'gasto');
    await this.sistemas.enviada(trx, 'gasto', {
      valores: completo.valores,
      anteriores: solicitud.enviado?.valores ?? null,
      zonaHoraria: empresa.zonaHoraria,
    });
    return { completo, version };
  }

  /**
   * HU-032 CA4 y CA6: el gasto de una rendición toma el estado de ella. No tiene etapas propias:
   * nadie lo decide por separado.
   */
  async acompanar(
    trx: Transaccion,
    empresaId: string,
    id: string,
    estado: 'Borrador' | 'En revisión' | 'Observada' | 'Aprobada',
  ): Promise<void> {
    const solicitud = await this.repositorio.buscar(trx, id, true);
    // Lo anulado dentro de una rendición aprobada ya no la sigue.
    if (!solicitud || solicitud.estado === estado || solicitud.estado === 'Cancelada') return;
    const ahora = this.reloj.ahora();
    let cambios: Partial<Solicitud> = { estado };
    if (estado === 'En revisión') {
      const { completo, version } = await this.revisarGasto(trx, empresaId, solicitud);
      const persona = (await this.directorio.integrantes(trx, [solicitud.solicitanteId])).get(
        solicitud.solicitanteId,
      );
      const empresa = await this.empresa(trx, empresaId);
      cambios = {
        ...completo,
        estado,
        codigo: solicitud.codigo ?? (await this.numero(trx, empresa, empresaId)),
        tipoVersion: version,
        areaId: persona?.areaId ?? null,
        ronda: solicitud.ronda + 1,
        fechaEnvio: ahora,
      };
    } else if (estado === 'Borrador') {
      cambios = { estado, enviado: null, fechaEnvio: null };
    }
    const nueva = await this.repositorio.actualizar(trx, solicitud, cambios, ahora);
    if (estado === 'En revisión') await this.adjuntos.marcarEnviados(trx, id);
    await this.repositorio.anotar(trx, empresaId, id, {
      tipo: 'rendicion',
      usuarioId: null,
      fecha: ahora,
      ronda: nueva.ronda,
      etapa: null,
      comentario: `${estado} con su rendición.`,
      detalle: {},
    });
  }

  private async numero(trx: Transaccion, empresa: Empresa, empresaId: string): Promise<string> {
    const anio = anioEn(empresa.zonaHoraria, this.reloj.ahora());
    const numero = await this.repositorio.siguienteCorrelativo(trx, empresaId, 'solicitud', anio);
    return codigo(empresa.prefijoSolicitud, anio, numero);
  }

  private async exigirLibre(trx: Transaccion, solicitud: Solicitud): Promise<void> {
    const sistema = (await this.tipos.buscar(trx, solicitud.tipoId))?.sistema ?? null;
    const motivo = await this.sistemas.retenida(trx, sistema, solicitud.id);
    if (motivo) throw new Conflicto('EN_RENDICION', motivo);
  }

  /** Bloquea la solicitud y exige ser su autor: 404 si no se ve y 403 si se ve. */
  private async propia(trx: Transaccion, acceso: ContextoAcceso, id: string): Promise<Permitido> {
    const permitido = await this.permisos.cargar(trx, acceso, id, true);
    if (!permitido.esAutor) throw new AccesoDenegado('solicitud', id);
    return permitido;
  }

  /** HU-018 CA2: campos y adjuntos listos para enviarse. */
  private async completo(
    trx: Transaccion,
    solicitud: Solicitud,
    formulario: Formulario,
    empresa: Empresa,
    sistema: Sistema | null,
  ) {
    if (!solicitud.asunto.trim()) throw new ErrorValidacion('Indique el asunto.', 'asunto');
    const compra = formulario.campos.some((c) => c.tipo === 'lineas');
    const valores = await this.sistemas.completar(trx, sistema, empresa.id, solicitud);
    const resultado = validarEnvio(
      formulario.campos,
      compra ? conTotal(valores) : valores,
      empresa.moneda,
    );
    if ('campo' in resultado) throw new ErrorValidacion(resultado.mensaje, resultado.campo);

    const vigentes: Adjunto[] = (await this.adjuntos.deSolicitud(trx, solicitud.id)).filter(
      (a) => !a.retiradoEn,
    );
    const infectado = vigentes.find((a) => a.analisis === 'Infectado');
    if (infectado) {
      throw new ErrorValidacion(
        `"${infectado.nombre}" no superó el análisis antimalware. Retírelo.`,
        'adjuntos',
      );
    }
    const pendiente = vigentes.find((a) => a.analisis === 'Pendiente');
    if (pendiente) {
      throw new ErrorValidacion(
        `"${pendiente.nombre}" todavía está en análisis. Intente en unos instantes.`,
        'adjuntos',
      );
    }
    const falta = formulario.adjuntos.find(
      (r) => r.obligatorio && !vigentes.some((a) => a.requisito === r.id),
    );
    if (falta) throw new ErrorValidacion(`Adjunte "${falta.nombre}".`, 'adjuntos');

    const { principal, conImportes } = resumenImportes(formulario.campos, resultado.valores);
    const enviado: Contenido = {
      asunto: solicitud.asunto,
      valores: resultado.valores,
      adjuntos: vigentes.map((a) => a.id),
    };
    return {
      valores: resultado.valores,
      importe: principal?.monto ?? null,
      moneda: principal?.moneda ?? null,
      tipoCambio: principal?.tipoCambio ?? null,
      conImportes,
      enviado,
    };
  }

  /** HU-061 CA2: un centro inactivo no admite operaciones nuevas. */
  private async centro(trx: Transaccion, valores: Valores, anterior: string | null) {
    const id = valores.centro_costo as string;
    const centro = esUuid(id) ? await this.centros.buscar(trx, id) : null;
    if (!centro || (!centro.activo && centro.id !== anterior)) {
      throw new ErrorValidacion('Seleccione un centro de costo activo.', 'centro_costo');
    }
    return centro;
  }

  private exigirSistema(acceso: ContextoAcceso, tipo: TipoSolicitud): void {
    if (!tipo.sistema) return;
    const modulo = tipo.sistema === 'compra' ? 'compras' : 'gastos';
    // Una rendición es registrar gastos.
    if (!acceso.modulos.includes(modulo) || !acceso.efectivos.permisos.has(`${modulo}.crear`)) {
      throw new AccesoDenegado(modulo);
    }
  }

  private async iniciarEtapa(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    ronda: number,
    numero: number,
  ): Promise<void> {
    const flujo = await this.tipos.flujo(trx, solicitud.tipoId, solicitud.flujoVersion as number);
    const definicion = etapasDeRuta(flujo, solicitud.ruta)[numero - 1];
    await this.etapas.iniciar(trx, empresaId, solicitud, definicion, ronda, numero);
  }

  /** HU-060: se elige al enviar, con el importe principal en moneda base (CA4). */
  private async ruta(
    trx: Transaccion,
    tipoId: string,
    version: number,
    areaId: string | null,
    { importe, moneda, tipoCambio }: Pick<Solicitud, 'importe' | 'moneda' | 'tipoCambio'>,
    empresa: Empresa,
  ): Promise<number | null> {
    const { rutas } = await this.tipos.flujo(trx, tipoId, version);
    const enBase = importeEnBase(importe, moneda, tipoCambio, empresa.moneda);
    return elegirRuta(rutas, { areaId, importe: enBase });
  }

  private deBorrador(valores: Valores): Valores {
    const aceptados = valoresDeBorrador(valores);
    if (!aceptados) throw new ErrorValidacion('Los valores no son válidos.', 'valores');
    return aceptados;
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return empresa;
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
    origen: OrigenPeticion,
    cambios?: Cambio[],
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
      },
      origen,
    );
  }
}
