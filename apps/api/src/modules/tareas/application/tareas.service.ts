/** HU-036: tareas asignadas a una persona o a un área. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { EventosDeNegocio, type TipoDeHecho } from '../../../shared/eventos-negocio';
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
import { AccesosService, type Alcance, type ContextoAcceso, type Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { DocumentosService } from '../../documentos';
import { ProcesosDeEmpresa, RepositorioEmpresas } from '../../empresas';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import {
  abierta,
  type AccionTarea,
  type Cumplimiento,
  cumplimiento,
  type Prioridad,
  transicion,
  vencida,
} from '../domain/tarea';
import { AvisosDeTareas } from './avisos-tareas.service';
import {
  type EntidadDeTarea,
  type FiltroTareas,
  RepositorioTareas,
  type Tarea,
  type VisibilidadTareas,
} from './repositorio-tareas';

export interface DatosTarea {
  titulo: string;
  descripcion: string;
  prioridad: Prioridad;
  fechaLimite: string;
  /** Uno de los dos: una persona o un área. */
  responsableId: string | null;
  areaId: string | null;
}

export interface Asociacion {
  entidadTipo: EntidadDeTarea | null;
  entidadId: string | null;
}

export interface Referencia {
  id: string;
  nombre: string;
}

export interface AccionesTarea {
  editar: boolean;
  tomar: boolean;
  iniciar: boolean;
  completar: boolean;
  cancelar: boolean;
  reabrir: boolean;
  comentar: boolean;
}

export interface VistaTarea {
  id: string;
  titulo: string;
  descripcion: string;
  prioridad: Prioridad;
  fechaLimite: string;
  estado: string;
  responsable: Referencia | null;
  area: Referencia | null;
  creadaPor: Referencia;
  /** Solo señala el registro: abrirlo exige su propio permiso. */
  entidad: { tipo: EntidadDeTarea; id: string } | null;
  vencida: boolean;
  cumplimiento: Cumplimiento;
  completadaEn: Date | null;
  fechaCreacion: Date;
  version: number;
  acciones: AccionesTarea;
}

export interface DetalleTarea extends VistaTarea {
  comentarios: { id: string; autor: Referencia; texto: string; fecha: Date }[];
}

export interface OpcionesTarea {
  responsables: Referencia[];
  areas: Referencia[];
}

/** Lo que la persona alcanza con una operación. */
interface Alcanzado {
  alcance: Alcance | undefined;
  areas: Set<string>;
  personas: Set<string>;
  areaPropia: string | null;
}

@Injectable()
export class TareasService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioTareas,
    private readonly accesos: AccesosService,
    private readonly directorio: DirectorioService,
    private readonly organizacion: ProcesosDeOrganizacion,
    private readonly documentos: DocumentosService,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeEmpresa,
    private readonly auditoria: AuditoriaService,
    private readonly eventos: EventosDeNegocio,
    private readonly avisos: AvisosDeTareas,
  ) {}

  onModuleInit(): void {
    this.procesos.alContarAbiertos('tareas', (trx) => this.repositorio.contarAbiertas(trx));
    this.organizacion.alContarAbiertosDeArea((trx, areaId) =>
      this.repositorio.contarAbiertas(trx, areaId),
    );
    this.organizacion.alListarPendientes(async (trx, usuarioId) =>
      (await this.repositorio.abiertasDe(trx, usuarioId)).map((t) => `Tarea "${t}"`),
    );
    this.organizacion.alExportarDatos(async (trx, usuarioId) => ({
      titulo: 'Tareas y comentarios',
      filas: [
        ['Tarea', 'Qué es', 'Texto escrito', 'Fecha'],
        ...(await this.repositorio.escritoPor(trx, usuarioId)).map((f) => [
          f.tarea,
          f.tipo,
          f.texto || null,
          f.fecha.toISOString(),
        ]),
      ],
    }));
  }

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroTareas,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaTarea>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibilidad = await this.visibilidad(trx, acceso);
      const completa = await this.consulta(trx, acceso, filtro);
      const tareas = await this.repositorio.listar(
        trx,
        visibilidad,
        completa,
        consulta.tamano,
        desplazamiento(consulta),
      );
      const total = await this.repositorio.contar(trx, visibilidad, completa);
      return pagina(await this.vistas(trx, acceso, tareas), total, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<DetalleTarea> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tarea = await this.visible(trx, acceso, id);
      const [vista] = await this.vistas(trx, acceso, [tarea]);
      const personas = await this.directorio.integrantes(trx);
      return {
        ...vista,
        comentarios: (await this.repositorio.comentarios(trx, id)).map((c) => ({
          id: c.id,
          autor: { id: c.autorId, nombre: personas.get(c.autorId)?.nombre ?? '' },
          texto: c.texto,
          fecha: c.fecha,
        })),
      };
    });
  }

  /** A quién y a qué área puede asignar. */
  opciones(acceso: ContextoAcceso): Promise<OpcionesTarea> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const operacion: Operacion = acceso.efectivos.permisos.has('tareas.crear')
        ? 'crear'
        : 'editar';
      const alcanzado = await this.alcanzado(trx, acceso, operacion);
      if (!alcanzado.alcance) return { responsables: [], areas: [] };
      const personas = await this.directorio.integrantes(trx);
      const candidatos = [...personas.keys()].filter((id) =>
        this.puedeAsignarA(acceso, alcanzado, id),
      );
      const elegibles = await this.accesos.elegibles(trx, candidatos);
      const porNombre = (a: Referencia, b: Referencia) => a.nombre.localeCompare(b.nombre, 'es');
      return {
        responsables: candidatos
          .filter((id) => elegibles.has(id))
          .map((id) => ({ id, nombre: personas.get(id)!.nombre }))
          .sort(porNombre),
        areas: [...(await this.directorio.areasActivas(trx))]
          .filter(([id]) => this.puedeAsignarAlArea(alcanzado, id))
          .map(([id, nombre]) => ({ id, nombre }))
          .sort(porNombre),
      };
    });
  }

  crear(
    acceso: ContextoAcceso,
    datos: DatosTarea,
    asociacion: Asociacion,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['tarea', datos, asociacion],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        await this.exigirDestino(trx, acceso, 'crear', datos);
        await this.exigirAsociacion(trx, acceso, asociacion);
        const id = randomUUID();
        const tarea: Tarea = {
          ...datos,
          ...asociacion,
          id,
          estado: 'Pendiente',
          completadaEn: null,
          creadoPor: usuarioId,
          fechaCreacion: ahora,
          version: 1,
        };
        await this.repositorio.insertar(trx, empresaId, tarea);
        await this.auditar(trx, acceso, 'tarea.creacion', id, origen);
        await this.avisos.asignada(trx, acceso, tarea);
        await this.emitir(trx, tarea, 'creacion');
        return id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosTarea,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tarea = await this.visible(trx, acceso, id, true);
      const [{ acciones }] = await this.vistas(trx, acceso, [tarea]);
      if (!acciones.editar) {
        if (!abierta(tarea.estado)) throw estadoNoPermite(tarea.estado);
        throw new AccesoDenegado('tarea', id);
      }
      if (tarea.version !== version) throw new ConflictoVersion();
      // Si el destino no cambia, una tarea tomada conserva su área.
      const igual = datos.responsableId
        ? datos.responsableId === tarea.responsableId
        : datos.areaId === tarea.areaId && tarea.responsableId === null;
      if (!igual) await this.exigirDestino(trx, acceso, 'editar', datos);
      const nueva: Tarea = {
        ...tarea,
        ...datos,
        responsableId: igual ? tarea.responsableId : datos.responsableId,
        areaId: igual ? tarea.areaId : datos.areaId,
      };
      await this.guardar(trx, acceso, tarea, nueva, origen);
    });
  }

  /** HU-049 CA2: lo que tiene plazo, para llevarlo al calendario de la empresa. */
  abiertasConPlazo(trx: Transaccion) {
    return this.repositorio.abiertasConPlazo(trx);
  }

  /** HU-038 CA2: la acción "asignar" de una automatización, con los permisos de su autor. */
  asignar(
    acceso: ContextoAcceso,
    id: string,
    responsableId: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tarea = await this.visible(trx, acceso, id, true);
      if (tarea.responsableId === responsableId) return;
      const [{ acciones }] = await this.vistas(trx, acceso, [tarea]);
      if (!acciones.editar) {
        if (!abierta(tarea.estado)) throw estadoNoPermite(tarea.estado);
        throw new AccesoDenegado('tarea', id);
      }
      const nueva: Tarea = { ...tarea, responsableId, areaId: null };
      await this.exigirDestino(trx, acceso, 'editar', nueva);
      await this.guardar(trx, acceso, tarea, nueva, origen);
    });
  }

  /** Quien integra el área toma una tarea suya y pasa a ser responsable. */
  tomar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tarea = await this.visible(trx, acceso, id, true);
      if (tarea.responsableId !== null || !abierta(tarea.estado)) {
        throw new Conflicto('TAREA_YA_TOMADA', 'La tarea ya tiene responsable o terminó.');
      }
      const [{ acciones }] = await this.vistas(trx, acceso, [tarea]);
      if (!acciones.tomar) throw new AccesoDenegado('tarea', id);
      if (tarea.version !== version) throw new ConflictoVersion();
      await this.guardar(trx, acceso, tarea, { ...tarea, responsableId: acceso.usuarioId }, origen);
    });
  }

  cambiarEstado(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    accion: AccionTarea,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tarea = await this.visible(trx, acceso, id, true);
      const estado = transicion(tarea.estado, accion);
      if (!estado) throw estadoNoPermite(tarea.estado);
      const [{ acciones }] = await this.vistas(trx, acceso, [tarea]);
      if (!acciones[accion]) throw new AccesoDenegado('tarea', id);
      if (tarea.version !== version) throw new ConflictoVersion();
      const completadaEn = estado === 'Completada' ? this.reloj.ahora() : null;
      await this.guardar(trx, acceso, tarea, { ...tarea, estado, completadaEn }, origen);
    });
  }

  comentar(acceso: ContextoAcceso, id: string, texto: string): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.visible(trx, acceso, id);
      if (!acceso.efectivos.permisos.has('tareas.editar')) throw new AccesoDenegado('tarea', id);
      await this.repositorio.comentar(trx, acceso.empresaId, id, {
        id: randomUUID(),
        autorId: acceso.usuarioId,
        texto,
        fecha: this.reloj.ahora(),
      });
    });
  }

  async visibilidad(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion = 'consultar',
  ): Promise<VisibilidadTareas> {
    const alcanzado = await this.alcanzado(trx, acceso, operacion);
    return {
      usuarioId: acceso.usuarioId,
      todaLaEmpresa: alcanzado.alcance === 'empresa',
      areas: [...alcanzado.areas],
      personas: [...alcanzado.personas],
      areaPropia: alcanzado.areaPropia,
    };
  }

  /** El filtro con la fecha de hoy en la zona de la empresa. */
  async consulta(trx: Transaccion, acceso: ContextoAcceso, filtro: FiltroTareas) {
    const personas = filtro.areaId ? [...(await this.directorio.integrantes(trx))] : [];
    return {
      ...filtro,
      hoy: (await this.calendario(trx, acceso.empresaId)).hoy,
      personasDelArea: personas.filter(([, p]) => p.areaId === filtro.areaId).map(([id]) => id),
    };
  }

  async vistas(trx: Transaccion, acceso: ContextoAcceso, tareas: Tarea[]): Promise<VistaTarea[]> {
    if (tareas.length === 0) return [];
    const personas = await this.directorio.integrantes(trx);
    const areas = await this.directorio.nombresDeAreas(trx);
    const { hoy, zona } = await this.calendario(trx, acceso.empresaId);
    const editar = await this.alcanzado(trx, acceso, 'editar');
    const eliminar = await this.alcanzado(trx, acceso, 'eliminar');
    const persona = (id: string) => ({ id, nombre: personas.get(id)?.nombre ?? '' });
    return tareas.map((t) => ({
      id: t.id,
      titulo: t.titulo,
      descripcion: t.descripcion,
      prioridad: t.prioridad,
      fechaLimite: t.fechaLimite,
      estado: t.estado,
      responsable: t.responsableId ? persona(t.responsableId) : null,
      area: t.areaId ? { id: t.areaId, nombre: areas.get(t.areaId) ?? '' } : null,
      creadaPor: persona(t.creadoPor),
      entidad: t.entidadTipo ? { tipo: t.entidadTipo, id: t.entidadId as string } : null,
      vencida: vencida(t, hoy),
      cumplimiento: cumplimiento(
        { ...t, completada: t.completadaEn ? diaEn(zona, t.completadaEn) : null },
        hoy,
      ),
      completadaEn: t.completadaEn,
      fechaCreacion: t.fechaCreacion,
      version: t.version,
      acciones: this.acciones(acceso, t, editar, eliminar),
    }));
  }

  private acciones(
    acceso: ContextoAcceso,
    tarea: Tarea,
    editar: Alcanzado,
    eliminar: Alcanzado,
  ): AccionesTarea {
    const yo = acceso.usuarioId;
    const puedeEditar = editar.alcance !== undefined;
    const autor = tarea.creadoPor === yo && puedeEditar;
    const dirige = this.cubre(editar, tarea);
    const encargado = tarea.responsableId === yo && puedeEditar;
    const admite = (accion: AccionTarea) => transicion(tarea.estado, accion) !== null;
    const avanza = (accion: AccionTarea) => admite(accion) && (encargado || autor || dirige);
    return {
      editar: abierta(tarea.estado) && (autor || dirige),
      tomar:
        puedeEditar &&
        abierta(tarea.estado) &&
        tarea.responsableId === null &&
        tarea.areaId !== null &&
        tarea.areaId === editar.areaPropia,
      iniciar: avanza('iniciar'),
      completar: avanza('completar'),
      cancelar: admite('cancelar') && (autor || this.cubre(eliminar, tarea)),
      reabrir: avanza('reabrir'),
      comentar: puedeEditar,
    };
  }

  /** Alcance de área o de empresa sobre la tarea; lo propio se decide aparte. */
  private cubre(alcanzado: Alcanzado, tarea: Tarea): boolean {
    if (alcanzado.alcance === 'empresa') return true;
    return (
      (tarea.areaId !== null && alcanzado.areas.has(tarea.areaId)) ||
      (tarea.responsableId !== null && alcanzado.personas.has(tarea.responsableId))
    );
  }

  private async alcanzado(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion,
  ): Promise<Alcanzado> {
    const alcance = acceso.efectivos.permisos.get(`tareas.${operacion}`);
    const personas = await this.directorio.integrantes(trx);
    const areas = new Set(
      alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
    );
    return {
      alcance,
      areas,
      personas: new Set(
        [...personas].filter(([, p]) => p.areaId && areas.has(p.areaId)).map(([id]) => id),
      ),
      areaPropia: personas.get(acceso.usuarioId)?.areaId ?? null,
    };
  }

  private puedeAsignarA(acceso: ContextoAcceso, alcanzado: Alcanzado, id: string): boolean {
    return alcanzado.alcance === 'empresa' || id === acceso.usuarioId || alcanzado.personas.has(id);
  }

  private puedeAsignarAlArea(alcanzado: Alcanzado, areaId: string): boolean {
    return (
      alcanzado.alcance === 'empresa' ||
      areaId === alcanzado.areaPropia ||
      alcanzado.areas.has(areaId)
    );
  }

  private async exigirDestino(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion,
    { responsableId, areaId }: DatosTarea,
  ): Promise<void> {
    if (!responsableId === !areaId) {
      throw new ErrorValidacion('Asigne la tarea a una persona o a un área.', 'responsableId');
    }
    const alcanzado = await this.alcanzado(trx, acceso, operacion);
    if (!alcanzado.alcance) throw new AccesoDenegado('tarea');
    if (responsableId) {
      if (
        !this.puedeAsignarA(acceso, alcanzado, responsableId) ||
        !(await this.accesos.esElegible(trx, responsableId))
      ) {
        throw new ErrorValidacion('Elija un usuario activo a su alcance.', 'responsableId');
      }
      return;
    }
    const activas = await this.directorio.areasActivas(trx);
    if (!activas.has(areaId as string) || !this.puedeAsignarAlArea(alcanzado, areaId as string)) {
      throw new ErrorValidacion('Elija un área activa a su alcance.', 'areaId');
    }
  }

  /** Asociar exige poder ver el registro; no da acceso a nadie más. */
  private async exigirAsociacion(
    trx: Transaccion,
    acceso: ContextoAcceso,
    { entidadTipo, entidadId }: Asociacion,
  ): Promise<void> {
    if (!entidadTipo && !entidadId) return;
    if (
      !entidadTipo ||
      !entidadId ||
      !(await this.documentos.veEntidad(trx, acceso, entidadTipo, entidadId))
    ) {
      throw new ErrorValidacion('El registro asociado no existe.', 'entidadId');
    }
  }

  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
  ): Promise<Tarea> {
    const tarea = await this.repositorio.buscar(trx, id, bloquear);
    const v = tarea ? await this.visibilidad(trx, acceso) : null;
    if (
      !tarea ||
      !v ||
      !(
        v.todaLaEmpresa ||
        tarea.responsableId === v.usuarioId ||
        tarea.creadoPor === v.usuarioId ||
        (tarea.areaId !== null && v.areas.includes(tarea.areaId)) ||
        (tarea.responsableId !== null && v.personas.includes(tarea.responsableId)) ||
        (tarea.responsableId === null && tarea.areaId === v.areaPropia)
      )
    ) {
      throw new RecursoNoEncontrado('tarea', id);
    }
    return tarea;
  }

  private async guardar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    antes: Tarea,
    despues: Tarea,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.repositorio.actualizar(trx, despues, acceso.usuarioId, this.reloj.ahora());
    if (despues.responsableId !== antes.responsableId) {
      await this.avisos.asignada(trx, acceso, { ...despues, version: antes.version + 1 });
    }
    await this.emitir(
      trx,
      { ...despues, version: antes.version + 1 },
      despues.estado === antes.estado ? 'actualizacion' : 'cambio_estado',
    );
    await this.auditar(
      trx,
      acceso,
      'tarea.modificacion',
      antes.id,
      origen,
      diferencias<Tarea>(antes, despues, [
        'titulo',
        'descripcion',
        'prioridad',
        'fechaLimite',
        'responsableId',
        'areaId',
        'estado',
      ]),
    );
  }

  private emitir(trx: Transaccion, t: Tarea, evento: TipoDeHecho): Promise<void> {
    return this.eventos.emitir(trx, {
      entidad: 'tarea',
      entidadId: t.id,
      evento,
      version: t.version,
      datos: {
        estado: t.estado,
        prioridad: t.prioridad,
        areaId: t.areaId,
        responsableId: t.responsableId,
      },
    });
  }

  private async calendario(
    trx: Transaccion,
    empresaId: string,
  ): Promise<{ hoy: string; zona: string }> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa) throw new Error('empresa de la sesión inexistente');
    return { hoy: diaEn(empresa.zonaHoraria, this.reloj.ahora()), zona: empresa.zonaHoraria };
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
        entidad: 'tarea',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}

const estadoNoPermite = (estado: string) =>
  new Conflicto('ESTADO_NO_PERMITE', `La tarea está en estado ${estado}.`);
