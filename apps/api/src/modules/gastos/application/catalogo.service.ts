/** HU-031 CA1: tipos de gasto y sus categorías, que se desactivan en vez de borrarse. */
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
import {
  type ClaseCatalogo,
  type DatosCatalogo,
  type ElementoCatalogo,
  RepositorioCatalogoGasto,
} from './repositorios';

/** El Administrador (configuración) o quien gestiona gastos en toda la empresa. */
export function administraCatalogo(acceso: ContextoAcceso, operacion: Operacion): boolean {
  const { permisos } = acceso.efectivos;
  return (
    permisos.has(`configuracion.${operacion}`) || permisos.get(`gastos.${operacion}`) === 'empresa'
  );
}

const nombreEnUso = () => new Conflicto('NOMBRE_EN_USO', 'Ya existe uno con ese nombre.', 'nombre');

@Injectable()
export class CatalogoGastoService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioCatalogoGasto,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(acceso: ContextoAcceso): Promise<ElementoCatalogo[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.listar(trx));
  }

  crear(
    acceso: ContextoAcceso,
    clase: ClaseCatalogo,
    datos: DatosCatalogo,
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
      contenido: ['catalogo_gasto', clase, datos.nombre, datos.tipoId, datos.activo],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        await this.exigirTipo(trx, clase, datos.tipoId);
        const id = randomUUID();
        const insertado = await this.repositorio.insertar(
          trx,
          empresaId,
          id,
          clase,
          datos,
          usuarioId,
          ahora,
        );
        if (!insertado) throw nombreEnUso();
        await this.auditar(trx, acceso, 'catalogo_gasto.creacion', id, origen);
        return id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosCatalogo,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.repositorio.buscar(trx, id);
      if (!actual) throw new RecursoNoEncontrado('catalogo_gasto', id);
      if (datos.tipoId !== actual.tipoId) {
        await this.exigirTipo(trx, actual.clase, datos.tipoId);
      }
      const resultado = await this.repositorio.actualizar(
        trx,
        id,
        version,
        datos,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'version') throw new ConflictoVersion();
      if (resultado === 'duplicado') throw nombreEnUso();
      await this.auditar(
        trx,
        acceso,
        'catalogo_gasto.modificacion',
        id,
        origen,
        diferencias<DatosCatalogo>(actual, datos, ['nombre', 'tipoId', 'activo']),
      );
    });
  }

  /** Una categoría admite gastos nuevos si ella y su tipo siguen activos. */
  static vigentes(elementos: ElementoCatalogo[]): ElementoCatalogo[] {
    const tipos = new Set(elementos.filter((e) => e.clase === 'tipo' && e.activo).map((e) => e.id));
    return elementos.filter(
      (e) => e.clase === 'categoria' && e.activo && tipos.has(e.tipoId as string),
    );
  }

  private async exigirTipo(
    trx: Transaccion,
    clase: ClaseCatalogo,
    tipoId: string | null,
  ): Promise<void> {
    if (clase === 'tipo') {
      if (tipoId !== null) throw new ErrorValidacion('Un tipo no pertenece a otro.', 'tipoId');
      return;
    }
    const tipo = tipoId ? await this.repositorio.buscar(trx, tipoId) : null;
    if (tipo?.clase !== 'tipo' || !tipo.activo) {
      throw new ErrorValidacion('Seleccione un tipo de gasto activo.', 'tipoId');
    }
  }

  private exigir(acceso: ContextoAcceso, operacion: Operacion): void {
    if (!administraCatalogo(acceso, operacion)) throw new AccesoDenegado('catalogo_gasto');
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
        entidad: 'catalogo_gasto',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
