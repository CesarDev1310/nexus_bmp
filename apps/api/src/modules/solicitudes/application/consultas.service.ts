/** HU-021 y HU-014: listado, detalle con su historial y resumen. */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { AccesoDenegado } from '../../../shared/errores';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { estaVencida, etapasDeRuta } from '../domain/flujo';
import {
  esDeGastos,
  type Adjunto,
  editable,
  puedeCerrarse,
  type EstadoSolicitud,
  type Formulario,
  type TipoEvento,
} from '../domain/solicitud';
import { EtapasService } from './etapas.service';
import { TiposDeSistema } from './tipos-de-sistema';
import {
  esAdministrador,
  type Permitido,
  PermisosSolicitudService,
  puedeCerrar,
} from './permisos.service';
import {
  type Fila,
  type Filtro,
  type Orden,
  RepositorioAdjuntos,
  RepositorioSolicitudes,
  RepositorioTipos,
  type Resumen,
} from './repositorios';

export const BANDEJAS = ['por_aprobar', 'sin_aprobador'] as const;
export type Bandeja = (typeof BANDEJAS)[number];

export type CriteriosSolicitud = Partial<
  Pick<
    Filtro,
    | 'codigo'
    | 'buscar'
    | 'tipoId'
    | 'estado'
    | 'desde'
    | 'hasta'
    | 'areaId'
    | 'solicitanteId'
    | 'aprobadorId'
    | 'pendienteDe'
    | 'vencida'
  >
> & { bandeja?: Bandeja };

export interface Referencia {
  id: string;
  nombre: string;
}

export interface ElementoLista {
  id: string;
  codigo: string | null;
  asunto: string;
  tipo: Referencia;
  estado: EstadoSolicitud;
  solicitante: Referencia;
  area: Referencia | null;
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  fechaCreacion: Date;
  fechaEnvio: Date | null;
  aprobadores: Referencia[];
  venceEn: Date | null;
  vencida: boolean;
  version: number;
}

/** Valores para elegir en los filtros, dentro de lo que la persona puede ver. */
export interface Opciones {
  tipos: Referencia[];
  areas: Referencia[];
  solicitantes: Referencia[];
  aprobadores: Referencia[];
}

const porNombre = (referencias: Referencia[]): Referencia[] =>
  referencias.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

export interface EventoVista {
  tipo: TipoEvento;
  usuario: Referencia | null;
  fecha: Date;
  ronda: number;
  etapa: number | null;
  comentario: string | null;
  /** El titular, cuando actuó su delegado. */
  enNombreDe: Referencia | null;
  cambios: string[];
  de: Referencia[];
  a: Referencia[];
}

export interface AdjuntoVista {
  id: string;
  requisito: string | null;
  nombre: string;
  tipo: string;
  tamano: number;
  analisis: Adjunto['analisis'];
  sensible: boolean;
  fechaCreacion: Date;
  retiradoEn: Date | null;
}

export interface Acciones {
  editar: boolean;
  enviar: boolean;
  reenviar: boolean;
  cancelar: boolean;
  decidir: boolean;
  anular: boolean;
  reasignar: boolean;
  cerrar: boolean;
  modificarCerrada: boolean;
}

export interface DetalleSolicitud {
  id: string;
  codigo: string | null;
  tipo: Referencia;
  estado: EstadoSolicitud;
  asunto: string;
  valores: Record<string, unknown>;
  importe: string | null;
  moneda: string | null;
  tipoCambio: string | null;
  solicitante: Referencia;
  area: Referencia | null;
  fechaCreacion: Date;
  fechaEnvio: Date | null;
  version: number;
  formulario: Formulario;
  adjuntos: AdjuntoVista[];
  etapa: {
    numero: number;
    total: number;
    /** Quienes deciden hoy. */
    aprobadores: Referencia[];
    delegaciones: { delegado: Referencia; titular: Referencia }[];
    venceEn: Date | null;
    vencida: boolean;
    sinAprobador: boolean;
  } | null;
  eventos: EventoVista[];
  acciones: Acciones;
  /** Ve solo lo que había al decidir (D-24). */
  soloLectura: boolean;
}

const NINGUNA: Acciones = {
  editar: false,
  enviar: false,
  reenviar: false,
  cancelar: false,
  decidir: false,
  anular: false,
  reasignar: false,
  cerrar: false,
  modificarCerrada: false,
};

/** Nombres de personas y áreas para presentar identificadores. */
export interface Nombres {
  persona(id: string): Referencia;
  area(id: string | null): Referencia | null;
}

@Injectable()
export class ConsultasService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly adjuntos: RepositorioAdjuntos,
    private readonly permisos: PermisosSolicitudService,
    private readonly directorio: DirectorioService,
    private readonly empresas: RepositorioEmpresas,
    private readonly etapas: EtapasService,
    private readonly sistemas: TiposDeSistema,
  ) {}

  listar(
    acceso: ContextoAcceso,
    criterios: CriteriosSolicitud,
    orden: Orden,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<ElementoLista>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const filtro = await this.filtro(trx, acceso, criterios);
      const total = await this.repositorio.contar(trx, filtro);
      const filas = await this.repositorio.listar(
        trx,
        filtro,
        orden,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(await this.elementos(trx, filas), total, consulta);
    });
  }

  /** HU-014 y HU-016: las cifras salen del mismo filtro que el listado. */
  resumen(
    acceso: ContextoAcceso,
    criterios: Pick<CriteriosSolicitud, 'desde' | 'hasta' | 'areaId' | 'estado'> = {},
  ): Promise<Resumen & { porAprobar: number; actualizado: Date }> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const cifras = await this.repositorio.resumen(trx, await this.filtro(trx, acceso, criterios));
      // Lo por aprobar siempre está en revisión: con otro estado no aplica.
      const aplica = !criterios.estado || criterios.estado === 'En revisión';
      const porAprobar = aplica
        ? await this.repositorio.contar(
            trx,
            await this.filtro(trx, acceso, { ...criterios, bandeja: 'por_aprobar' }),
          )
        : 0;
      return { ...cifras, porAprobar, actualizado: this.reloj.ahora() };
    });
  }

  opciones(acceso: ContextoAcceso): Promise<Opciones> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { todaLaEmpresa, areas } = await this.permisos.visibilidad(trx, acceso);
      const personas = [...(await this.directorio.integrantes(trx))];
      const visible = (areaId: string | null) =>
        todaLaEmpresa || (areaId !== null && areas.includes(areaId));
      const nombrar = (lista: typeof personas): Referencia[] =>
        porNombre(lista.map(([id, p]) => ({ id, nombre: p.nombre })));
      return {
        tipos: porNombre((await this.tipos.listar(trx)).map(({ id, nombre }) => ({ id, nombre }))),
        areas: porNombre(
          [...(await this.directorio.nombresDeAreas(trx))]
            .filter(([id]) => visible(id))
            .map(([id, nombre]) => ({ id, nombre })),
        ),
        solicitantes: nombrar(
          personas.filter(([id, p]) => id === acceso.usuarioId || visible(p.areaId)),
        ),
        // Quien solo ve lo suyo no necesita el directorio de aprobadores.
        aprobadores: todaLaEmpresa || areas.length > 0 ? nombrar(personas) : [],
      };
    });
  }

  /**
   * El filtro que respeta lo autorizado. La bandeja "Por aprobar" incluye lo asignado aunque
   * esté fuera del alcance habitual (HU-021 CA4).
   */
  async filtro(
    trx: Transaccion,
    acceso: ContextoAcceso,
    { bandeja, ...criterios }: CriteriosSolicitud,
    operacion: 'consultar' | 'exportar' = 'consultar',
  ): Promise<Filtro> {
    const empresa = await this.empresas.detalle(trx, acceso.empresaId);
    const base = {
      ...criterios,
      zonaHoraria: empresa?.zonaHoraria ?? 'UTC',
      ahora: this.reloj.ahora(),
    };
    // HU-059: lo pendiente de una persona cuenta las delegaciones de hoy.
    const pendienteDe = bandeja === 'por_aprobar' ? acceso.usuarioId : criterios.pendienteDe;
    const delegacion = pendienteDe ? await this.etapas.delegacionesDe(trx, pendienteDe) : {};
    if (bandeja === 'por_aprobar') {
      return { ...base, ...delegacion, visibilidad: null, pendienteDe: acceso.usuarioId };
    }
    if (bandeja === 'sin_aprobador') {
      if (!esAdministrador(acceso)) throw new AccesoDenegado('solicitudes');
      return { ...base, visibilidad: null, sinAprobador: true };
    }
    const visibilidad = await this.permisos.visibilidad(trx, acceso, operacion);
    return { ...base, ...delegacion, visibilidad };
  }

  async nombres(trx: Transaccion): Promise<Nombres> {
    const personas = await this.directorio.integrantes(trx);
    const areas = await this.directorio.nombresDeAreas(trx);
    return {
      persona: (id) => ({ id, nombre: personas.get(id)?.nombre ?? '' }),
      area: (id) => (id ? { id, nombre: areas.get(id) ?? '' } : null),
    };
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<DetalleSolicitud> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const permitido = await this.permisos.cargar(trx, acceso, id);
      const { solicitud, instantanea } = permitido;
      const visto = instantanea?.detalle.visto;
      const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
      const formulario = await this.tipos.formulario(
        trx,
        solicitud.tipoId,
        solicitud.tipoVersion ?? (tipo?.versionActual as number),
      );
      const nombres = await this.nombres(trx);
      const adjuntos = (await this.adjuntos.deSolicitud(trx, id)).filter((a) =>
        this.permisos.veAdjunto(acceso, permitido, a),
      );
      const eventos = (await this.repositorio.eventos(trx, id)).filter(
        (e) => !instantanea || e.fecha <= instantanea.fecha,
      );

      return {
        id: solicitud.id,
        codigo: solicitud.codigo,
        tipo: { id: solicitud.tipoId, nombre: tipo?.nombre ?? '' },
        estado: visto?.estado ?? solicitud.estado,
        asunto: visto?.asunto ?? solicitud.asunto,
        valores: visto?.valores ?? solicitud.valores,
        importe: visto ? null : solicitud.importe,
        moneda: visto ? null : solicitud.moneda,
        tipoCambio: visto ? null : solicitud.tipoCambio,
        solicitante: nombres.persona(solicitud.solicitanteId),
        area: nombres.area(solicitud.areaId),
        fechaCreacion: solicitud.fechaCreacion,
        fechaEnvio: solicitud.fechaEnvio,
        version: solicitud.version,
        formulario,
        adjuntos: adjuntos.map((a) => ({
          id: a.id,
          requisito: a.requisito,
          nombre: a.nombre,
          tipo: a.tipo,
          tamano: a.tamano,
          analisis: a.analisis,
          sensible: a.sensible,
          fechaCreacion: a.fechaCreacion,
          retiradoEn: visto ? null : a.retiradoEn,
        })),
        etapa: await this.etapaVista(trx, permitido, nombres),
        eventos: eventos.map((e) => ({
          tipo: e.tipo,
          usuario: e.usuarioId ? nombres.persona(e.usuarioId) : null,
          fecha: e.fecha,
          ronda: e.ronda,
          etapa: e.etapa,
          comentario: e.comentario,
          enNombreDe: e.detalle.enNombreDe ? nombres.persona(e.detalle.enNombreDe) : null,
          cambios: e.detalle.cambios ?? [],
          de: (e.detalle.de ?? []).map((p) => nombres.persona(p)),
          a: (e.detalle.a ?? []).map((p) => nombres.persona(p)),
        })),
        acciones: this.acciones(
          acceso,
          permitido,
          esDeGastos(tipo?.sistema),
          (await this.sistemas.retenida(trx, tipo?.sistema ?? null, id)) !== null,
        ),
        soloLectura: instantanea !== null,
      };
    });
  }

  private async elementos(trx: Transaccion, filas: Fila[]): Promise<ElementoLista[]> {
    const nombres = await this.nombres(trx);
    return filas.map((f) => ({
      id: f.id,
      codigo: f.codigo,
      asunto: f.asunto,
      tipo: { id: f.tipoId, nombre: f.tipoNombre },
      estado: f.estado,
      solicitante: nombres.persona(f.solicitanteId),
      area: nombres.area(f.areaId),
      importe: f.importe,
      moneda: f.moneda,
      tipoCambio: f.tipoCambio,
      fechaCreacion: f.fechaCreacion,
      fechaEnvio: f.fechaEnvio,
      aprobadores: f.aprobadores.map((a) => nombres.persona(a)),
      venceEn: f.venceEn,
      vencida: f.vencida,
      version: f.version,
    }));
  }

  /** HU-021 CA2. */
  private async etapaVista(
    trx: Transaccion,
    { solicitud, etapa }: Permitido,
    nombres: Nombres,
  ): Promise<DetalleSolicitud['etapa']> {
    if (!etapa) return null;
    const flujo = await this.tipos.flujo(trx, solicitud.tipoId, solicitud.flujoVersion as number);
    const deciden = await this.etapas.efectivos(trx, solicitud, etapa);
    return {
      numero: etapa.numero,
      total: etapasDeRuta(flujo, solicitud.ruta).length,
      aprobadores: deciden.map((d) => nombres.persona(d.usuarioId)),
      delegaciones: deciden.flatMap((d) =>
        d.enNombreDe
          ? [{ delegado: nombres.persona(d.usuarioId), titular: nombres.persona(d.enNombreDe) }]
          : [],
      ),
      venceEn: etapa.venceEn,
      vencida: estaVencida(etapa.venceEn, this.reloj.ahora()),
      sinAprobador: etapa.aprobadores.length === 0,
    };
  }

  /** Orienta a la interfaz; cada operación vuelve a autorizarse. */
  private acciones(
    acceso: ContextoAcceso,
    permitido: Permitido,
    esGasto: boolean,
    retenida: boolean,
  ): Acciones {
    const { solicitud, etapa, esAutor, esAprobador, esAdministrador: admin } = permitido;
    if (permitido.instantanea) return NINGUNA;
    const autorActivo = esAutor && acceso.efectivos.permisos.has('solicitudes.editar');
    const enRevision = solicitud.estado === 'En revisión' && etapa !== null;
    return {
      editar: autorActivo && editable(solicitud.estado),
      enviar: autorActivo && !retenida && solicitud.estado === 'Borrador',
      reenviar: autorActivo && !retenida && solicitud.estado === 'Observada',
      cancelar: autorActivo && !retenida && editable(solicitud.estado),
      decidir: enRevision && esAprobador && !esAutor && !acceso.efectivos.auditorPuro,
      // Un gasto solo se anula una vez aprobado, desde su módulo, y no se cierra (HU-062).
      anular: enRevision && admin && !esGasto,
      reasignar: enRevision && admin,
      cerrar: !esGasto && puedeCerrarse(solicitud.estado) && puedeCerrar(acceso),
      modificarCerrada:
        solicitud.estado === 'Cerrada' &&
        acceso.efectivos.especiales.has('solicitudes.modificar_cerradas'),
    };
  }
}
