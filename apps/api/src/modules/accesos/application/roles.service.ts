import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorApi,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { type Accion, AuditoriaService, diferencias } from '../../auditoria';
import {
  amplia,
  clavePermiso,
  conservaAdministracion,
  type Concesiones,
  permitidoParaAuditor,
  ROLES_FIJOS,
} from '../domain/permisos';
import { AccesosService } from './accesos.service';
import type { ContextoAcceso } from './contexto';
import { type DatosRol, RepositorioAccesos, type Rol } from './repositorio-accesos';

const nombreEnUso = () =>
  new Conflicto('NOMBRE_EN_USO', 'Ya existe un rol con ese nombre.', 'nombre');

const resumen = (c: Concesiones): string[] => [
  ...c.permisos.map((p) => `${clavePermiso(p.modulo, p.operacion)}:${p.alcance}`),
  ...c.especiales,
];

/** HU-009: definición de los roles de la empresa. */
@Injectable()
export class RolesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioAccesos,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(acceso: ContextoAcceso): Promise<Rol[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.roles(trx));
  }

  crear(acceso: ContextoAcceso, datos: DatosRol, origen: OrigenPeticion): Promise<string> {
    this.exigirSinRepetidos(datos);
    const id = randomUUID();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      if (
        !(await this.repositorio.insertarRol(trx, acceso.empresaId, id, datos, acceso.usuarioId))
      ) {
        throw nombreEnUso();
      }
      await this.auditar(trx, acceso, 'rol.creacion', id, datos, null, origen);
      return id;
    });
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosRol,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirSinRepetidos(datos);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const rol = await this.buscar(trx, id);
      if (rol.clave === 'auditor' && !permitidoParaAuditor(datos)) {
        throw new ErrorApi(
          403,
          'ROL_DE_SISTEMA',
          'El rol Auditor solo admite permisos de consulta y exportación.',
        );
      }
      if (rol.clave === 'administrador' && !conservaAdministracion(datos)) {
        throw new Conflicto(
          'ROL_DE_SISTEMA',
          'El rol Administrador empresarial debe conservar la configuración de la empresa.',
        );
      }
      const propios = await this.accesos.rolesDe(trx, acceso.usuarioId);
      if (propios.some((r) => r.id === id) && amplia(acceso.efectivos, rol, datos)) {
        throw new AccesoDenegado('rol', id);
      }
      const resultado = await this.repositorio.actualizarRol(
        trx,
        id,
        version,
        datos,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'version') throw new ConflictoVersion();
      if (resultado === 'duplicado') throw nombreEnUso();
      await this.auditar(trx, acceso, 'rol.modificacion', id, datos, rol, origen);
    });
  }

  eliminar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const rol = await this.buscar(trx, id);
      if (rol.clave && ROLES_FIJOS.includes(rol.clave)) {
        throw new Conflicto('ROL_DE_SISTEMA', 'Este rol es del sistema y no puede eliminarse.');
      }
      if (rol.usuarios > 0) {
        throw new Conflicto('ROL_EN_USO', 'El rol tiene usuarios asignados.');
      }
      await this.repositorio.eliminarRol(trx, id);
      await this.auditar(trx, acceso, 'rol.eliminacion', id, null, rol, origen);
    });
  }

  private exigirSinRepetidos(datos: DatosRol): void {
    const claves = datos.permisos.map((p) => clavePermiso(p.modulo, p.operacion));
    if (new Set(claves).size !== claves.length) {
      throw new ErrorValidacion('Hay permisos repetidos.', 'permisos');
    }
  }

  private async buscar(trx: Transaccion, id: string): Promise<Rol> {
    const rol = await this.repositorio.rol(trx, id);
    if (!rol) throw new RecursoNoEncontrado('rol', id);
    return rol;
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    despues: DatosRol | null,
    antes: DatosRol | null,
    origen: OrigenPeticion,
  ): Promise<void> {
    const nuevos = despues ? resumen(despues) : [];
    const previos = antes ? resumen(antes) : [];
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'rol',
        entidadId: id,
        resultado: 'exito',
        detalle: {
          agregados: nuevos.filter((p) => !previos.includes(p)),
          quitados: previos.filter((p) => !nuevos.includes(p)),
        },
        cambios: diferencias(
          { nombre: antes?.nombre, permisos: previos.sort() },
          { nombre: despues?.nombre, permisos: nuevos.sort() },
          ['nombre', 'permisos'],
        ),
      },
      origen,
    );
  }
}
