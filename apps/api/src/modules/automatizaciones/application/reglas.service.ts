/** HU-038: las reglas de la empresa; HU-039: sus ejecuciones y el reintento manual. */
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
import { AccesosService, type ContextoAcceso, type Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import type { Modulo } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { SolicitudesService } from '../../solicitudes';
import {
  type AccionRegla,
  type EntidadRegla,
  type EventoRegla,
  leerAccion,
  leerCondiciones,
} from '../domain/regla';
import {
  type Ejecucion,
  type FiltroEjecuciones,
  type Regla,
  RepositorioAutomatizaciones,
} from './repositorio';

export interface DatosRegla {
  nombre: string;
  entidad: EntidadRegla;
  evento: EventoRegla;
  condiciones: unknown[];
  accion: unknown;
  activa: boolean;
}

/** Lo que quien guarda la regla debe poder hacer por sí mismo. */
const PERMISOS: Partial<Record<AccionRegla['tipo'], [Modulo, Operacion]>> = {
  crear_tarea: ['tareas', 'crear'],
  asignar_tarea: ['tareas', 'editar'],
  iniciar_flujo: ['solicitudes', 'crear'],
};

const nombreEnUso = () =>
  new Conflicto('NOMBRE_EN_USO', 'Ya hay una regla con ese nombre.', 'nombre');

@Injectable()
export class ReglasService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioAutomatizaciones,
    private readonly accesos: AccesosService,
    private readonly directorio: DirectorioService,
    private readonly solicitudes: SolicitudesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(acceso: ContextoAcceso): Promise<Regla[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.reglas(trx));
  }

  crear(acceso: ContextoAcceso, datos: DatosRegla, origen: OrigenPeticion): Promise<string> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const regla: Regla = {
        ...(await this.revisar(trx, acceso, datos)),
        id: randomUUID(),
        autorId: acceso.usuarioId,
        version: 1,
      };
      const ahora = this.reloj.ahora();
      if (!(await this.repositorio.insertarRegla(trx, acceso.empresaId, regla, ahora))) {
        throw nombreEnUso();
      }
      await this.auditar(trx, acceso, 'automatizacion.creacion', regla.id, origen, {
        nombre: regla.nombre,
      });
      return regla.id;
    });
  }

  /** CA3: activar o desactivar conserva todo lo configurado. */
  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosRegla,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.repositorio.regla(trx, id, true);
      if (!actual) throw new RecursoNoEncontrado('automatizacion', id);
      if (actual.version !== version) throw new ConflictoVersion();
      const revisada = await this.revisar(trx, acceso, datos);
      if (await this.repositorio.nombreEnUso(trx, revisada.nombre, id)) throw nombreEnUso();
      await this.repositorio.actualizarRegla(
        trx,
        { ...revisada, id, autorId: acceso.usuarioId, version },
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(trx, acceso, 'automatizacion.modificacion', id, origen, {
        nombre: revisada.nombre,
        activa: revisada.activa,
      });
    });
  }

  ejecuciones(
    acceso: ContextoAcceso,
    filtro: FiltroEjecuciones,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Ejecucion>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { elementos, total } = await this.repositorio.ejecuciones(
        trx,
        filtro,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(elementos, total, consulta);
    });
  }

  /** HU-039 CA3. */
  reintentar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const ejecucion = await this.repositorio.ejecucion(trx, id, true);
      if (!ejecucion) throw new RecursoNoEncontrado('ejecucion', id);
      if (ejecucion.estado !== 'Fallida') {
        throw new Conflicto('ESTADO_NO_PERMITE', 'Solo se reintenta una ejecución fallida.');
      }
      await this.repositorio.resolver(trx, id, {
        estado: 'Pendiente',
        intentos: 0,
        error: null,
        proximo: this.reloj.ahora(),
        terminada: null,
      });
      await this.auditar(trx, acceso, 'automatizacion.reintento', ejecucion.reglaId, origen, {
        ejecucion: id,
      });
    });
  }

  private async revisar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    datos: DatosRegla,
  ): Promise<Omit<Regla, 'id' | 'autorId' | 'version'>> {
    const condiciones = leerCondiciones(datos.entidad, datos.condiciones);
    const accion = leerAccion(datos.entidad, datos.accion);
    const permiso = PERMISOS[accion.tipo];
    if (permiso) {
      const [modulo, operacion] = permiso;
      if (!acceso.modulos.includes(modulo)) {
        throw new ErrorValidacion('El módulo de esa acción no está habilitado.', 'tipo');
      }
      if (!acceso.efectivos.permisos.has(`${modulo}.${operacion}`)) {
        throw new AccesoDenegado(modulo);
      }
    }
    await this.exigirReferencias(trx, accion);
    const { nombre, entidad, evento, activa } = datos;
    return { nombre, entidad, evento, activa, condiciones, accion };
  }

  private async exigirReferencias(trx: Transaccion, accion: AccionRegla): Promise<void> {
    const persona = async (id: string, campo: string) => {
      if (!(await this.accesos.esElegible(trx, id))) {
        throw new ErrorValidacion('Elija un usuario activo.', campo);
      }
    };
    switch (accion.tipo) {
      case 'notificar':
        if (accion.usuarioId) await persona(accion.usuarioId, 'usuarioId');
        else if (!(await this.accesos.rol(trx, accion.rolId as string))) {
          throw new ErrorValidacion('El rol no existe.', 'rolId');
        }
        return;
      case 'crear_tarea':
        if (accion.responsableId) await persona(accion.responsableId, 'responsableId');
        else if (!(await this.directorio.areasActivas(trx)).has(accion.areaId as string)) {
          throw new ErrorValidacion('Elija un área activa.', 'areaId');
        }
        return;
      case 'asignar_tarea':
        await persona(accion.responsableId, 'responsableId');
        return;
      case 'iniciar_flujo':
        if (!(await this.solicitudes.tipoVigente(trx, accion.tipoId))) {
          throw new ErrorValidacion('Elija un tipo de solicitud activo.', 'tipoId');
        }
    }
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'automatizacion',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
