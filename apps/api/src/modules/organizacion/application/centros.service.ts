/** HU-061: centros de costo para imputar compras y gastos. */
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
import { idempotente } from '../../../shared/idempotencia';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { type CentroCosto, type DatosCentro, RepositorioCentros } from './repositorio-centros';
import { RepositorioOrganizacion } from './repositorio-organizacion';

export type VistaCentro = CentroCosto & { area: string };

const codigoEnUso = () =>
  new Conflicto('CODIGO_EN_USO', 'Ya existe un centro de costo con ese código.', 'codigo');

/** El Administrador (configuración) o quien gestiona gastos en toda la empresa. */
export function administraCentros(acceso: ContextoAcceso, operacion: Operacion): boolean {
  const { permisos } = acceso.efectivos;
  return (
    permisos.has(`configuracion.${operacion}`) || permisos.get(`gastos.${operacion}`) === 'empresa'
  );
}

@Injectable()
export class CentrosService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioCentros,
    private readonly organizacion: RepositorioOrganizacion,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Quien registra una operación necesita elegir uno: la lista es de toda la empresa. */
  listar(acceso: ContextoAcceso): Promise<VistaCentro[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const areas = new Map((await this.organizacion.areas(trx)).map((a) => [a.id, a.nombre]));
      return (await this.repositorio.listar(trx)).map((c) => ({
        ...c,
        area: areas.get(c.areaId) ?? '',
      }));
    });
  }

  /** Para validar una imputación; incluye los inactivos. */
  buscar(trx: Transaccion, id: string): Promise<CentroCosto | null> {
    return this.repositorio.buscar(trx, id);
  }

  async todos(trx: Transaccion): Promise<CentroCosto[]> {
    return this.repositorio.listar(trx);
  }

  crear(
    acceso: ContextoAcceso,
    datos: DatosCentro,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigir(acceso, 'crear');
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['centro', datos.codigo, datos.nombre, datos.areaId, datos.activo],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        await this.exigirArea(trx, datos.areaId);
        const id = randomUUID();
        const insertado = await this.repositorio.insertar(
          trx,
          empresaId,
          id,
          datos,
          usuarioId,
          ahora,
        );
        if (!insertado) throw codigoEnUso();
        await this.auditar(trx, acceso, 'centro_costo.creacion', id, origen);
        return id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosCentro,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.existente(trx, id);
      if (datos.areaId !== actual.areaId) await this.exigirArea(trx, datos.areaId);
      const resultado = await this.repositorio.actualizar(
        trx,
        id,
        version,
        datos,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'version') throw new ConflictoVersion();
      if (resultado === 'duplicado') throw codigoEnUso();
      await this.auditar(
        trx,
        acceso,
        'centro_costo.modificacion',
        id,
        origen,
        diferencias<DatosCentro>(actual, datos, ['codigo', 'nombre', 'areaId', 'activo']),
      );
    });
  }

  /** CA2: con movimientos no se elimina, se desactiva. */
  async eliminar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    this.exigir(acceso, 'eliminar');
    try {
      await this.db.enEmpresa(acceso.empresaId, async (trx) => {
        await this.existente(trx, id);
        await this.repositorio.eliminar(trx, id);
        await this.auditar(trx, acceso, 'centro_costo.eliminacion', id, origen);
      });
    } catch (error) {
      if ((error as { code?: string }).code !== '23503') throw error;
      throw new Conflicto(
        'CENTRO_CON_MOVIMIENTOS',
        'El centro tiene movimientos: desactívelo en vez de eliminarlo.',
      );
    }
  }

  private exigir(acceso: ContextoAcceso, operacion: Operacion): void {
    if (!administraCentros(acceso, operacion)) throw new AccesoDenegado('centro_costo');
  }

  private async existente(trx: Transaccion, id: string): Promise<CentroCosto> {
    const centro = await this.repositorio.buscar(trx, id);
    if (!centro) throw new RecursoNoEncontrado('centro_costo', id);
    return centro;
  }

  private async exigirArea(trx: Transaccion, areaId: string): Promise<void> {
    const area = (await this.organizacion.areas(trx)).find((a) => a.id === areaId);
    if (!area?.activa) throw new ErrorValidacion('Seleccione un área activa.', 'areaId');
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
        entidad: 'centro_costo',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
