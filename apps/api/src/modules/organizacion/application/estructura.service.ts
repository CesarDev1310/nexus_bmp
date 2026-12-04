import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService } from '../../auditoria';
import { CuentasService } from '../../identidad';
import { altura, creaCiclo, MAXIMO_NIVELES, nivel, subarbol } from '../domain/arbol';
import { ProcesosDeOrganizacion } from './procesos';
import {
  type Area,
  type Cargo,
  type DatosArea,
  type DatosCargo,
  type Guardado,
  RepositorioOrganizacion,
} from './repositorio-organizacion';

const comoNodos = (areas: Area[]) => areas.map((a) => ({ id: a.id, padreId: a.padreId }));
const comoNodosCargo = (cargos: Cargo[]) =>
  cargos.map((c) => ({ id: c.id, padreId: c.superiorId }));

const nombreEnUso = (que: string) =>
  new Conflicto('NOMBRE_EN_USO', `Ya existe ${que} con ese nombre en este nivel.`, 'nombre');
const ciclo = (campo: string) =>
  new Conflicto('CICLO_JERARQUIA', 'El cambio crearía un ciclo en la jerarquía.', campo);

function exigirGuardado(resultado: Guardado, que: string): void {
  if (resultado === 'version') throw new ConflictoVersion();
  if (resultado === 'duplicado') throw nombreEnUso(que);
}

/** HU-012: áreas, cargos y jerarquías. */
@Injectable()
export class EstructuraService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioOrganizacion,
    private readonly cuentas: CuentasService,
    private readonly procesos: ProcesosDeOrganizacion,
    private readonly auditoria: AuditoriaService,
  ) {}

  async areas(acceso: ContextoAcceso): Promise<(Area & { nivel: number })[]> {
    const areas = await this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.areas(trx));
    const nodos = comoNodos(areas);
    return areas.map((a) => ({ ...a, nivel: nivel(nodos, a.id) }));
  }

  /** El área y sus descendientes: así se interpreta el alcance "área" (HU-009 CA3). */
  async conSubareas(trx: Transaccion, areaIds: string[]): Promise<Set<string>> {
    const nodos = comoNodos(await this.repositorio.areas(trx));
    return new Set(areaIds.flatMap((id) => [...subarbol(nodos, id)]));
  }

  crearArea(acceso: ContextoAcceso, datos: DatosArea, origen: OrigenPeticion): Promise<string> {
    const id = randomUUID();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.repositorio.bloquearJerarquia(trx, acceso.empresaId);
      const areas = await this.repositorio.areas(trx);
      this.exigirPadre(areas, datos.padreId);
      this.exigirNiveles(nivel(comoNodos(areas), datos.padreId) + 1);
      await this.exigirJefeActivo(trx, datos.jefeId);
      if (
        !(await this.repositorio.insertarArea(trx, acceso.empresaId, id, datos, acceso.usuarioId))
      ) {
        throw nombreEnUso('un área');
      }
      await this.auditar(trx, acceso, 'area.creacion', 'area', id, origen);
      return id;
    });
  }

  editarArea(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosArea,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.repositorio.bloquearJerarquia(trx, acceso.empresaId);
      const areas = await this.repositorio.areas(trx);
      const actual = areas.find((a) => a.id === id);
      if (!actual) throw new RecursoNoEncontrado('area', id);

      const nodos = comoNodos(areas);
      if (datos.padreId !== actual.padreId) {
        if (creaCiclo(nodos, id, datos.padreId)) throw ciclo('padreId');
        this.exigirPadre(areas, datos.padreId);
        this.exigirNiveles(nivel(nodos, datos.padreId) + altura(nodos, id));
      }
      if (datos.jefeId !== actual.jefeId) await this.exigirJefeActivo(trx, datos.jefeId);
      if (actual.activa && !datos.activa) await this.exigirSinUso(trx, areas, id);
      if (!actual.activa && datos.activa) this.exigirPadre(areas, datos.padreId);

      exigirGuardado(
        await this.repositorio.actualizarArea(
          trx,
          id,
          version,
          datos,
          acceso.usuarioId,
          this.reloj.ahora(),
        ),
        'un área',
      );
      // Mover el área también cambia quién es el jefe superior.
      if (datos.jefeId !== actual.jefeId || datos.padreId !== actual.padreId) {
        await this.procesos.jefeCambiado(trx, id, datos.jefeId);
      }
      await this.auditar(trx, acceso, 'area.modificacion', 'area', id, origen);
    });
  }

  cargos(acceso: ContextoAcceso): Promise<Cargo[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.cargos(trx));
  }

  crearCargo(acceso: ContextoAcceso, datos: DatosCargo, origen: OrigenPeticion): Promise<string> {
    const id = randomUUID();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.repositorio.bloquearJerarquia(trx, acceso.empresaId);
      this.exigirSuperior(await this.repositorio.cargos(trx), datos.superiorId);
      if (
        !(await this.repositorio.insertarCargo(trx, acceso.empresaId, id, datos, acceso.usuarioId))
      ) {
        throw nombreEnUso('un cargo');
      }
      await this.auditar(trx, acceso, 'cargo.creacion', 'cargo', id, origen);
      return id;
    });
  }

  editarCargo(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosCargo,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.repositorio.bloquearJerarquia(trx, acceso.empresaId);
      const cargos = await this.repositorio.cargos(trx);
      const actual = cargos.find((c) => c.id === id);
      if (!actual) throw new RecursoNoEncontrado('cargo', id);
      if (datos.superiorId !== actual.superiorId) {
        if (creaCiclo(comoNodosCargo(cargos), id, datos.superiorId)) throw ciclo('superiorId');
        this.exigirSuperior(cargos, datos.superiorId);
      }
      exigirGuardado(
        await this.repositorio.actualizarCargo(
          trx,
          id,
          version,
          datos,
          acceso.usuarioId,
          this.reloj.ahora(),
        ),
        'un cargo',
      );
      await this.auditar(trx, acceso, 'cargo.modificacion', 'cargo', id, origen);
    });
  }

  private exigirPadre(areas: Area[], padreId: string | null): void {
    if (padreId && !areas.some((a) => a.id === padreId && a.activa)) {
      throw new ErrorValidacion('El área superior no existe o está desactivada.', 'padreId');
    }
  }

  private exigirSuperior(cargos: Cargo[], superiorId: string | null): void {
    if (superiorId && !cargos.some((c) => c.id === superiorId && c.activo)) {
      throw new ErrorValidacion('El cargo superior no existe o está desactivado.', 'superiorId');
    }
  }

  private exigirNiveles(niveles: number): void {
    if (niveles > MAXIMO_NIVELES) {
      throw new ErrorValidacion(`Las áreas admiten hasta ${MAXIMO_NIVELES} niveles.`, 'padreId');
    }
  }

  private async exigirJefeActivo(trx: Transaccion, jefeId: string | null): Promise<void> {
    if (!jefeId) return;
    if ((await this.cuentas.estados(trx)).get(jefeId)?.estado !== 'Activo') {
      throw new ErrorValidacion('El jefe debe ser un usuario activo.', 'jefeId');
    }
  }

  /** HU-012 CA4. Los usuarios dados de baja no cuentan. */
  private async exigirSinUso(trx: Transaccion, areas: Area[], id: string): Promise<void> {
    const motivos: string[] = [];
    const estados = await this.cuentas.estados(trx);
    const personas = await this.repositorio.personas(trx);
    if (personas.some((p) => p.areaId === id && estados.get(p.id)?.estado !== 'Inactivo')) {
      motivos.push('usuarios');
    }
    if (areas.some((a) => a.padreId === id && a.activa)) motivos.push('subáreas activas');
    if ((await this.procesos.abiertosDeArea(trx, id)) > 0) motivos.push('procesos abiertos');
    if (motivos.length > 0) {
      throw new Conflicto(
        'AREA_EN_USO',
        `No se puede desactivar: el área tiene ${motivos.join(', ')}.`,
      );
    }
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    entidad: string,
    id: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad,
        entidadId: id,
        resultado: 'exito',
      },
      origen,
    );
  }
}
