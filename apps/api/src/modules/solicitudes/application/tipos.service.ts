/** HU-017 y HU-019: tipos de solicitud, sus formularios y flujos versionados. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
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
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService } from '../../auditoria';
import { definicionInvalida } from '../domain/campos';
import { type DefinicionEtapa, etapaInvalida, MAXIMO_ETAPAS } from '../domain/flujo';
import { estable, type Formulario, type TipoSolicitud } from '../domain/solicitud';
import { type CambiosTipo, RepositorioTipos } from './repositorios';

export interface VistaTipo extends Formulario {
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
  versionFormulario: number;
  conFlujo: boolean;
  /** Solo para quien configura. */
  etapas: DefinicionEtapa[] | null;
}

export interface DatosTipo extends Formulario {
  nombre: string;
  activo: boolean;
}

const nombreEnUso = () =>
  new Conflicto('NOMBRE_EN_USO', 'Ya existe un tipo con ese nombre.', 'nombre');

const configura = (acceso: ContextoAcceso): boolean =>
  acceso.efectivos.permisos.has('configuracion.consultar');

@Injectable()
export class TiposService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioTipos,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Quien no configura solo ve los activos: son los que admiten solicitudes. */
  listar(acceso: ContextoAcceso, consulta: ConsultaPaginada): Promise<Pagina<VistaTipo>> {
    this.exigirModulo(acceso);
    const texto = consulta.buscar?.toLocaleLowerCase('es');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibles = (await this.repositorio.listar(trx)).filter(
        (t) =>
          (configura(acceso) || t.activo) &&
          (!texto || t.nombre.toLocaleLowerCase('es').includes(texto)),
      );
      const inicio = desplazamiento(consulta);
      const vistas: VistaTipo[] = [];
      for (const tipo of visibles.slice(inicio, inicio + consulta.tamano)) {
        vistas.push(await this.vista(trx, acceso, tipo));
      }
      return pagina(vistas, visibles.length, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<VistaTipo> {
    this.exigirModulo(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id);
      if (!tipo.activo && !configura(acceso)) throw new RecursoNoEncontrado('tipo_solicitud', id);
      return this.vista(trx, acceso, tipo);
    });
  }

  crear(acceso: ContextoAcceso, datos: DatosTipo, origen: OrigenPeticion): Promise<string> {
    this.exigirModulo(acceso);
    const formulario = this.formulario(datos);
    const id = randomUUID();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const ahora = this.reloj.ahora();
      const { empresaId, usuarioId } = acceso;
      if (!(await this.repositorio.insertar(trx, empresaId, id, datos.nombre, usuarioId, ahora))) {
        throw nombreEnUso();
      }
      await this.repositorio.insertarFormulario(
        trx,
        empresaId,
        id,
        1,
        formulario,
        usuarioId,
        ahora,
      );
      if (!datos.activo) await this.cambiar(trx, acceso, id, 1, { activo: false });
      await this.auditar(trx, acceso, 'tipo_solicitud.creacion', id, origen);
      return id;
    });
  }

  /** CA4: cambiar el formulario crea una versión nueva; lo enviado conserva la suya. */
  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosTipo,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirModulo(acceso);
    const formulario = this.formulario(datos);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id, true);
      const actual = await this.repositorio.formulario(trx, id, tipo.versionActual);
      const nuevaVersion = estable(actual) !== estable(formulario);
      const numero = nuevaVersion ? tipo.versionActual + 1 : tipo.versionActual;
      await this.cambiar(trx, acceso, id, version, {
        nombre: datos.nombre,
        activo: datos.activo,
        versionActual: numero,
      });
      if (nuevaVersion) {
        await this.repositorio.insertarFormulario(
          trx,
          acceso.empresaId,
          id,
          numero,
          formulario,
          acceso.usuarioId,
          this.reloj.ahora(),
        );
      }
      await this.auditar(trx, acceso, 'tipo_solicitud.modificacion', id, origen);
    });
  }

  /** HU-019 CA3: se valida al activar y cada activación es una versión del flujo. */
  activarFlujo(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    etapas: DefinicionEtapa[],
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirModulo(acceso);
    if (etapas.length < 1 || etapas.length > MAXIMO_ETAPAS) {
      throw new ErrorValidacion(`Un flujo tiene de 1 a ${MAXIMO_ETAPAS} etapas.`, 'etapas');
    }
    const limpias = etapas.map((etapa) => {
      const problema = etapaInvalida(etapa);
      if (problema) throw new ErrorValidacion(problema, 'etapas');
      return {
        tipo: etapa.tipo,
        usuarioId: etapa.tipo === 'usuario' ? etapa.usuarioId : null,
        rolId: etapa.tipo === 'rol' ? etapa.rolId : null,
        ambito: etapa.tipo === 'rol' ? etapa.ambito : null,
        plazoHoras: etapa.plazoHoras ?? null,
      };
    });
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id, true);
      for (const etapa of limpias) await this.exigirAprobadores(trx, etapa);
      const numero = (tipo.flujoActual ?? 0) + 1;
      await this.cambiar(trx, acceso, id, version, { flujoActual: numero });
      await this.repositorio.insertarFlujo(
        trx,
        acceso.empresaId,
        id,
        numero,
        limpias,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(trx, acceso, 'flujo.activacion', id, origen);
    });
  }

  private async exigirAprobadores(trx: Transaccion, etapa: DefinicionEtapa): Promise<void> {
    if (etapa.tipo === 'usuario') {
      if (!(await this.accesos.esElegible(trx, etapa.usuarioId as string))) {
        throw new ErrorValidacion(
          'El aprobador debe ser un usuario activo que no sea solo Auditor.',
          'etapas',
        );
      }
      return;
    }
    if (etapa.tipo !== 'rol') return;
    const rol = await this.accesos.rol(trx, etapa.rolId as string);
    if (!rol?.permisos.some((p) => p.modulo === 'solicitudes' && p.operacion === 'aprobar')) {
      throw new ErrorValidacion('El rol no tiene permiso para aprobar solicitudes.', 'etapas');
    }
    const conRol = await this.accesos.usuariosConRol(trx, rol.id);
    if ((await this.accesos.elegibles(trx, conRol)).size === 0) {
      throw new ErrorValidacion(`Ningún usuario activo tiene el rol ${rol.nombre}.`, 'etapas');
    }
  }

  private formulario(datos: DatosTipo): Formulario {
    const formulario = { campos: datos.campos, adjuntos: datos.adjuntos };
    const problema = definicionInvalida(formulario.campos, formulario.adjuntos);
    if (problema) throw new ErrorValidacion(problema.mensaje, problema.campo);
    return formulario;
  }

  private async vista(
    trx: Transaccion,
    acceso: ContextoAcceso,
    tipo: TipoSolicitud,
  ): Promise<VistaTipo> {
    const formulario = await this.repositorio.formulario(trx, tipo.id, tipo.versionActual);
    return {
      ...formulario,
      id: tipo.id,
      nombre: tipo.nombre,
      activo: tipo.activo,
      version: tipo.version,
      versionFormulario: tipo.versionActual,
      conFlujo: tipo.flujoActual !== null,
      etapas:
        configura(acceso) && tipo.flujoActual !== null
          ? await this.repositorio.flujo(trx, tipo.id, tipo.flujoActual)
          : null,
    };
  }

  private async buscar(trx: Transaccion, id: string, bloquear = false): Promise<TipoSolicitud> {
    const tipo = await this.repositorio.buscar(trx, id, bloquear);
    if (!tipo) throw new RecursoNoEncontrado('tipo_solicitud', id);
    return tipo;
  }

  private async cambiar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    version: number,
    cambios: CambiosTipo,
  ): Promise<void> {
    const resultado = await this.repositorio.actualizar(
      trx,
      id,
      version,
      cambios,
      acceso.usuarioId,
      this.reloj.ahora(),
    );
    if (resultado === 'version') throw new ConflictoVersion();
    if (resultado === 'duplicado') throw nombreEnUso();
  }

  private exigirModulo(acceso: ContextoAcceso): void {
    if (!acceso.modulos.includes('solicitudes')) throw new AccesoDenegado('solicitudes');
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'tipo_solicitud',
        entidadId: id,
        resultado: 'exito',
      },
      origen,
    );
  }
}
