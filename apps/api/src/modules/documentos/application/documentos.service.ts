/** HU-063: documentos clasificados, versionados y buscables según permisos. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { Antivirus, type Veredicto } from '../../../shared/antivirus';
import type { ArchivoSubido } from '../../../shared/archivos';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { MAXIMO_ADJUNTOS, nombreSeguro, revisarDocumento } from '../../../shared/documentos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { ConsumoDeEmpresa } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import {
  ANTICIPACION_POR_DEFECTO,
  type Documento,
  type EntidadTipo,
  etiquetasLimpias,
  type Vencimiento,
  type VersionDocumento,
} from '../domain/documento';
import { type Criterios, RepositorioDocumentos, type Visibilidad } from './repositorio';

const ENLACE_SEG = 5 * 60;
/** Además del permiso documental, exigen poder ver el registro. */
const CON_VISIBILIDAD_PROPIA: readonly EntidadTipo[] = ['solicitud', 'orden', 'cotizacion'];
const LOTE = 10;
const RESERVA_SEG = 120;
const ESPERA_MAXIMA_SEG = 3600;

const huella = (dato: Buffer | string): Buffer => createHash('sha256').update(dato).digest();

export interface EntidadDocumental {
  areaId: string | null;
  /** Mientras lo sea, quien subió un documento puede eliminarlo. */
  editable: boolean;
}

/** Null: no existe o la persona no puede verla. */
export type ResolverEntidad = (
  trx: Transaccion,
  acceso: ContextoAcceso,
  id: string,
) => Promise<EntidadDocumental | null>;

export interface DatosDocumento {
  nombre: string;
  categoria: string;
  etiquetas: string[];
  sensible: boolean;
}

export interface DocumentoNuevo extends DatosDocumento {
  entidadTipo: EntidadTipo;
  /** Sin él, el documento es de la empresa. */
  entidadId?: string;
}

export interface VistaVersion {
  id: string;
  numero: number;
  nombreArchivo: string;
  tamano: number;
  analisis: string;
  autor: { id: string; nombre: string };
  fecha: Date;
}

export interface VistaDocumento extends DatosDocumento, Vencimiento {
  id: string;
  entidadTipo: EntidadTipo;
  entidadId: string;
  version: number;
  creadoPor: { id: string; nombre: string };
  fechaCreacion: Date;
  versiones: VistaVersion[];
  acciones: { editar: boolean; eliminar: boolean };
}

@Injectable()
export class DocumentosService implements OnModuleInit {
  private readonly entidades = new Map<EntidadTipo, ResolverEntidad>();

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly antivirus: Antivirus,
    private readonly registro: Registro,
    private readonly repositorio: RepositorioDocumentos,
    private readonly directorio: DirectorioService,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
    private readonly consumo: ConsumoDeEmpresa,
  ) {}

  onModuleInit(): void {
    this.consumo.alMedirAlmacenamiento((trx) => this.repositorio.bytes(trx));
    this.registrarEntidad('empresa', (_trx, acceso, id) =>
      Promise.resolve(id === acceso.empresaId ? { areaId: null, editable: true } : null),
    );
    this.registrarEntidad('area', async (trx, _acceso, id) =>
      (await this.directorio.nombresDeAreas(trx)).has(id) ? { areaId: id, editable: true } : null,
    );
    this.planificador.registrar({
      nombre: 'antimalware-documentos',
      ejecutar: () => this.analizarPendientes(),
    });
  }

  /** Cada módulo aporta a qué registros suyos se pueden asociar documentos. */
  registrarEntidad(tipo: EntidadTipo, resolver: ResolverEntidad): void {
    this.entidades.set(tipo, resolver);
  }

  /** Cuántos documentos activos tiene un registro. */
  contarDeEntidad(trx: Transaccion, tipo: EntidadTipo, id: string): Promise<number> {
    return this.repositorio.contarDeEntidad(trx, tipo, id);
  }

  listar(
    acceso: ContextoAcceso,
    criterios: Criterios,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaDocumento>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibilidad = await this.visibilidad(trx, acceso);
      const { documentos, total } = await this.repositorio.listar(
        trx,
        { ...visibilidad, ocultos: await this.ocultos(trx, acceso, visibilidad) },
        criterios,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(await this.vistas(trx, acceso, documentos), total, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<VistaDocumento> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const documento = await this.visible(trx, acceso, id);
      return (await this.vistas(trx, acceso, [documento]))[0];
    });
  }

  async crear(
    acceso: ContextoAcceso,
    datos: DocumentoNuevo,
    archivo: ArchivoSubido | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const entidadId = datos.entidadId ?? acceso.empresaId;
    // Antes de guardar nada: entidad, alcance y cupo.
    await this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.destino(trx, acceso, datos.entidadTipo, entidadId),
    );
    const id = randomUUID();
    await this.almacenar(acceso, id, archivo, origen, async (trx, version) => {
      const entidad = await this.destino(trx, acceso, datos.entidadTipo, entidadId);
      await this.repositorio.insertar(trx, acceso.empresaId, {
        id,
        nombre: datos.nombre,
        categoria: datos.categoria,
        etiquetas: etiquetasLimpias(datos.etiquetas),
        entidadTipo: datos.entidadTipo,
        entidadId,
        areaId: entidad.areaId,
        sensible: datos.sensible,
        estado: 'Activo',
        creadoPor: acceso.usuarioId,
        fechaCreacion: version.fechaCreacion,
        version: 1,
        venceEl: null,
        anticipacionDias: ANTICIPACION_POR_DEFECTO,
        responsables: [],
        avisadoAnticipacion: false,
        avisadoVencido: false,
      });
      await this.repositorio.insertarVersion(trx, acceso.empresaId, { ...version, numero: 1 });
      await this.auditar(trx, acceso, 'documento.carga', id, origen);
    });
    return id;
  }

  /** CA2: una versión nueva se suma; las anteriores quedan. */
  async nuevaVersion(
    acceso: ContextoAcceso,
    id: string,
    archivo: ArchivoSubido | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.db.enEmpresa(acceso.empresaId, (trx) => this.modificable(trx, acceso, id, 'editar'));
    await this.almacenar(acceso, id, archivo, origen, async (trx, version) => {
      await this.modificable(trx, acceso, id, 'editar');
      const [ultima] = await this.repositorio.versiones(trx, [id]);
      const numero = ultima.numero + 1;
      await this.repositorio.insertarVersion(trx, acceso.empresaId, { ...version, numero });
      await this.auditar(trx, acceso, 'documento.version', id, origen);
    });
  }

  modificar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosDocumento,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const documento = await this.modificable(trx, acceso, id, 'editar');
      if (documento.version !== version) throw new ConflictoVersion();
      const cambios = { ...datos, etiquetas: etiquetasLimpias(datos.etiquetas) };
      await this.repositorio.actualizar(
        trx,
        documento,
        cambios,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(
        trx,
        acceso,
        'documento.modificacion',
        id,
        origen,
        diferencias<DatosDocumento>(documento, cambios, [
          'nombre',
          'categoria',
          'etiquetas',
          'sensible',
        ]),
      );
    });
  }

  /** HU-035 CA1: quien puede editar el documento fija cuándo vence y a quién avisar. */
  fijarVencimiento(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: Vencimiento,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const documento = await this.modificable(trx, acceso, id, 'editar');
      if (documento.version !== version) throw new ConflictoVersion();
      const responsables = datos.venceEl ? [...new Set(datos.responsables)] : [];
      if (datos.venceEl && responsables.length === 0) {
        throw new ErrorValidacion('Seleccione al menos un responsable.', 'responsables');
      }
      if ((await this.directorio.integrantes(trx, responsables)).size !== responsables.length) {
        throw new ErrorValidacion('Seleccione personas de la empresa.', 'responsables');
      }
      const nuevo = { ...datos, responsables };
      await this.repositorio.guardarVencimiento(
        trx,
        documento,
        nuevo,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(
        trx,
        acceso,
        'documento.vencimiento',
        id,
        origen,
        diferencias<Vencimiento>(documento, nuevo, ['venceEl', 'anticipacionDias', 'responsables']),
      );
    });
  }

  /** A quién se puede nombrar responsable. */
  responsables(acceso: ContextoAcceso): Promise<{ id: string; nombre: string }[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) =>
      [...(await this.directorio.integrantes(trx))]
        .map(([id, { nombre }]) => ({ id, nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    );
  }

  /** CA4: la eliminación es lógica; archivos y versiones se conservan. */
  eliminar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const documento = await this.modificable(trx, acceso, id, 'eliminar');
      if (!(await this.seElimina(trx, acceso, documento))) {
        throw new Conflicto(
          'REGISTRO_NO_EDITABLE',
          'El registro asociado ya no admite quitar documentos.',
        );
      }
      await this.repositorio.actualizar(
        trx,
        documento,
        { estado: 'Eliminado' },
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(trx, acceso, 'documento.eliminacion', id, origen);
    });
  }

  /** Enlace de 5 minutos, solo para versiones analizadas. */
  enlace(
    acceso: ContextoAcceso,
    id: string,
    versionId: string,
  ): Promise<{ url: string; expiraEn: Date }> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.visible(trx, acceso, id);
      const version = await this.repositorio.version(trx, versionId);
      if (!version || version.documentoId !== id) {
        throw new RecursoNoEncontrado('documento', versionId);
      }
      this.exigirLimpio(version);
      const token = randomBytes(32).toString('base64url');
      const expiraEn = this.sumar(this.reloj.ahora(), ENLACE_SEG);
      await this.repositorio.guardarEnlace(trx, acceso.empresaId, huella(token), {
        versionId,
        usuarioId: acceso.usuarioId,
        expiraEn,
      });
      return { url: `/api/v1/documentos/descargas/${token}`, expiraEn };
    });
  }

  async descargar(
    acceso: ContextoAcceso,
    token: string,
    origen: OrigenPeticion,
  ): Promise<{ contenido: Readable; nombre: string; tipo: string; tamano: number }> {
    const version = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const enlace = await this.repositorio.enlace(trx, huella(token));
      if (
        !enlace ||
        enlace.usuarioId !== acceso.usuarioId ||
        this.reloj.ahora() >= enlace.expiraEn
      ) {
        throw new RecursoNoEncontrado('enlace');
      }
      const version = (await this.repositorio.version(trx, enlace.versionId)) as VersionDocumento;
      // El permiso pudo cambiar desde que se emitió el enlace.
      await this.visible(trx, acceso, version.documentoId);
      this.exigirLimpio(version);
      await this.auditar(trx, acceso, 'documento.descarga', version.documentoId, origen);
      return version;
    });
    return {
      contenido: await this.almacen.leer(version.clave),
      nombre: version.nombreArchivo,
      tipo: version.tipo,
      tamano: version.tamano,
    };
  }

  async analizarPendientes(): Promise<void> {
    const ahora = this.reloj.ahora();
    const empresas = await this.db.comoPlataforma((trx) =>
      this.repositorio.empresasConPendientes(trx, ahora),
    );
    for (const empresaId of empresas) {
      const pendientes = await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.reclamarPendientes(trx, ahora, this.sumar(ahora, RESERVA_SEG), LOTE),
      );
      for (const version of pendientes) await this.analizar(empresaId, version);
    }
  }

  private async analizar(empresaId: string, version: VersionDocumento): Promise<void> {
    let veredicto: Veredicto;
    try {
      veredicto = await this.antivirus.analizar(
        await buffer(await this.almacen.leer(version.clave)),
      );
    } catch (error) {
      const intentos = version.intentos + 1;
      const espera = Math.min(30 * 2 ** (intentos - 1), ESPERA_MAXIMA_SEG);
      await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.analizado(trx, version.id, {
          intentos,
          proximoAnalisis: this.sumar(this.reloj.ahora(), espera),
        }),
      );
      this.registro.escribir('aviso', 'Análisis antimalware no disponible', {
        versionId: version.id,
        intentos,
        tipo: (error as Error).name,
      });
      return;
    }
    await this.db.enEmpresa(empresaId, async (trx) => {
      await this.repositorio.analizado(trx, version.id, { analisis: veredicto });
      if (veredicto === 'Infectado') {
        await this.auditoria.registrar(
          trx,
          empresaId,
          {
            usuarioId: null,
            accion: 'documento.rechazado',
            entidad: 'documento',
            entidadId: version.documentoId,
            resultado: 'fallo',
            detalle: { motivo: 'antimalware' },
          },
          { correlacionId: randomUUID(), ip: null },
        );
      }
    });
    // El contenido infectado no se conserva; queda el registro.
    if (veredicto === 'Infectado') await this.almacen.eliminar(version.clave);
  }

  /** Valida y guarda el archivo; si el registro falla, no queda huérfano. */
  private async almacenar(
    acceso: ContextoAcceso,
    documentoId: string,
    archivo: ArchivoSubido | undefined,
    origen: OrigenPeticion,
    registrar: (trx: Transaccion, version: Omit<VersionDocumento, 'numero'>) => Promise<void>,
  ): Promise<void> {
    if (!archivo) throw new ErrorValidacion('Adjunte el archivo.', 'archivo');
    const nombre = nombreSeguro(archivo.originalname);
    const revision = revisarDocumento(nombre, archivo.buffer);
    if ('rechazo' in revision) {
      await this.auditoria.registrarAparte(
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'documento.rechazado',
          entidad: 'documento',
          entidadId: documentoId,
          resultado: 'fallo',
          detalle: { motivo: revision.rechazo },
        },
        origen,
      );
      throw new ErrorValidacion(revision.rechazo, 'archivo');
    }
    const id = randomUUID();
    const clave = claveTenant(acceso.empresaId, 'documentos', id);
    await this.almacen.guardar(clave, archivo.buffer, revision.tipo);
    try {
      await this.db.enEmpresa(acceso.empresaId, async (trx) => {
        await this.consumo.exigirEspacio(trx, archivo.buffer.length);
        await registrar(trx, {
          id,
          documentoId,
          nombreArchivo: nombre,
          tipo: revision.tipo,
          tamano: archivo.buffer.length,
          clave,
          sha256: huella(archivo.buffer).toString('hex'),
          analisis: 'Pendiente',
          intentos: 0,
          autorId: acceso.usuarioId,
          fechaCreacion: this.reloj.ahora(),
        });
      });
    } catch (error) {
      await this.almacen.eliminar(clave);
      throw error;
    }
  }

  /** La entidad a la que se asocia: visible, dentro del alcance de registro y con cupo. */
  private async destino(
    trx: Transaccion,
    acceso: ContextoAcceso,
    tipo: EntidadTipo,
    id: string,
  ): Promise<EntidadDocumental> {
    const entidad = await this.entidades.get(tipo)?.(trx, acceso, id);
    if (!entidad) throw new ErrorValidacion('El registro asociado no existe.', 'entidadId');
    const deLaOrganizacion = tipo === 'empresa' || tipo === 'area';
    const alcance = acceso.efectivos.permisos.get('documentos.crear');
    if (deLaOrganizacion && alcance !== 'empresa') {
      const areas =
        alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [];
      if (!areas.includes(entidad.areaId ?? '')) throw new AccesoDenegado('documento');
    }
    if (
      !deLaOrganizacion &&
      (await this.repositorio.contarDeEntidad(trx, tipo, id)) >= MAXIMO_ADJUNTOS
    ) {
      throw new ErrorValidacion(`Se admiten hasta ${MAXIMO_ADJUNTOS} documentos.`, 'archivo');
    }
    return entidad;
  }

  private async visibilidad(
    trx: Transaccion,
    acceso: ContextoAcceso,
    operacion: Operacion = 'consultar',
  ): Promise<Visibilidad> {
    const alcance = acceso.efectivos.permisos.get(`documentos.${operacion}`);
    return {
      usuarioId: acceso.usuarioId,
      todaLaEmpresa: alcance === 'empresa',
      areas: alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
      sensibles: acceso.efectivos.especiales.has('documentos.sensibles'),
    };
  }

  private cubre(visibilidad: Visibilidad, documento: Documento): boolean {
    return (
      visibilidad.todaLaEmpresa ||
      documento.creadoPor === visibilidad.usuarioId ||
      visibilidad.areas.includes(documento.areaId ?? '')
    );
  }

  /** El documento, solo si la persona puede verlo; si no, no existe (D-09). */
  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
  ): Promise<Documento> {
    const documento = await this.repositorio.buscar(trx, id, bloquear);
    const visibilidad = await this.visibilidad(trx, acceso);
    if (
      !documento ||
      documento.estado !== 'Activo' ||
      !this.cubre(visibilidad, documento) ||
      (documento.sensible && !visibilidad.sensibles && documento.creadoPor !== acceso.usuarioId) ||
      !(await this.veRegistro(trx, acceso, documento.entidadTipo, documento.entidadId))
    ) {
      throw new RecursoNoEncontrado('documento', id);
    }
    return documento;
  }

  /** Para quien asocia otra cosa a un registro: ¿existe y la persona puede verlo? */
  async veEntidad(
    trx: Transaccion,
    acceso: ContextoAcceso,
    tipo: EntidadTipo,
    id: string,
  ): Promise<boolean> {
    return (await this.entidades.get(tipo)?.(trx, acceso, id)) != null;
  }

  private async veRegistro(
    trx: Transaccion,
    acceso: ContextoAcceso,
    tipo: EntidadTipo,
    id: string,
  ): Promise<boolean> {
    if (!CON_VISIBILIDAD_PROPIA.includes(tipo)) return true;
    return !!(await this.entidades.get(tipo)?.(trx, acceso, id));
  }

  private async ocultos(
    trx: Transaccion,
    acceso: ContextoAcceso,
    visibilidad: Visibilidad,
  ): Promise<string[]> {
    const registros = await this.repositorio.registrosAsociados(
      trx,
      visibilidad,
      CON_VISIBILIDAD_PROPIA,
    );
    const ocultos: string[] = [];
    for (const { tipo, id } of registros) {
      if (!(await this.veRegistro(trx, acceso, tipo, id))) ocultos.push(id);
    }
    return ocultos;
  }

  /** Visible y dentro del alcance de la operación: si solo se ve, 403. */
  private async modificable(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    operacion: 'editar' | 'eliminar',
  ): Promise<Documento> {
    const documento = await this.visible(trx, acceso, id, true);
    const permitido =
      acceso.efectivos.permisos.has(`documentos.${operacion}`) &&
      this.cubre(await this.visibilidad(trx, acceso, operacion), documento);
    if (!permitido) throw new AccesoDenegado('documento', id);
    return documento;
  }

  /** Lo propio solo se elimina mientras el registro sea editable (sección 3). */
  private async seElimina(
    trx: Transaccion,
    acceso: ContextoAcceso,
    documento: Documento,
  ): Promise<boolean> {
    if (acceso.efectivos.permisos.get('documentos.eliminar') !== 'propios') return true;
    const resolver = this.entidades.get(documento.entidadTipo);
    return (await resolver?.(trx, acceso, documento.entidadId))?.editable ?? false;
  }

  private async vistas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    documentos: Documento[],
  ): Promise<VistaDocumento[]> {
    if (documentos.length === 0) return [];
    const versiones = await this.repositorio.versiones(
      trx,
      documentos.map((d) => d.id),
    );
    const personas = await this.directorio.integrantes(trx);
    const persona = (id: string) => ({ id, nombre: personas.get(id)?.nombre ?? '' });
    const editar = await this.visibilidad(trx, acceso, 'editar');
    const eliminar = await this.visibilidad(trx, acceso, 'eliminar');
    const puede = (operacion: Operacion) =>
      acceso.efectivos.permisos.has(`documentos.${operacion}`);

    return documentos.map((d) => ({
      id: d.id,
      nombre: d.nombre,
      categoria: d.categoria,
      etiquetas: d.etiquetas,
      entidadTipo: d.entidadTipo,
      entidadId: d.entidadId,
      sensible: d.sensible,
      version: d.version,
      venceEl: d.venceEl,
      anticipacionDias: d.anticipacionDias,
      responsables: d.responsables,
      creadoPor: persona(d.creadoPor),
      fechaCreacion: d.fechaCreacion,
      versiones: versiones
        .filter((v) => v.documentoId === d.id)
        .map((v) => ({
          id: v.id,
          numero: v.numero,
          nombreArchivo: v.nombreArchivo,
          tamano: v.tamano,
          analisis: v.analisis,
          autor: persona(v.autorId),
          fecha: v.fechaCreacion,
        })),
      acciones: {
        editar: puede('editar') && this.cubre(editar, d),
        eliminar: puede('eliminar') && this.cubre(eliminar, d),
      },
    }));
  }

  private exigirLimpio(version: VersionDocumento): void {
    if (version.analisis !== 'Limpio') {
      throw new Conflicto(
        'ARCHIVO_NO_DISPONIBLE',
        version.analisis === 'Pendiente'
          ? 'El archivo todavía está en análisis.'
          : 'El archivo no superó el análisis antimalware.',
      );
    }
  }

  private sumar(fecha: Date, segundos: number): Date {
    return new Date(fecha.getTime() + segundos * 1000);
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
        entidad: 'documento',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
