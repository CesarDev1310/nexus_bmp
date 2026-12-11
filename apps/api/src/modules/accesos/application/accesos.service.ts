import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { Conflicto, ErrorValidacion } from '../../../shared/errores';
import { CuentasService } from '../../identidad';
import {
  combinar,
  clavePermiso,
  type Efectivos,
  esAuditorPuro,
  type Operacion,
  type RolBase,
  ROLES_PREDEFINIDOS,
} from '../domain/permisos';
import type { Modulo } from '../../empresas';
import { RepositorioAccesos } from './repositorio-accesos';

/**
 * Roles y permisos de los usuarios de la empresa en contexto. Todo opera dentro de la
 * transacción de quien llama.
 */
@Injectable()
export class AccesosService {
  constructor(
    private readonly repositorio: RepositorioAccesos,
    private readonly cuentas: CuentasService,
  ) {}

  /** HU-003 CA4. */
  crearPredefinidos(trx: Transaccion, empresaId: string): Promise<void> {
    return this.repositorio.crearPredefinidos(trx, empresaId, ROLES_PREDEFINIDOS);
  }

  async efectivos(trx: Transaccion, usuarioId: string): Promise<Efectivos> {
    return combinar(await this.rolesDe(trx, usuarioId));
  }

  /** Roles que rigen para el usuario: los asignados más el rol base Colaborador. */
  async rolesDe(trx: Transaccion, usuarioId: string): Promise<RolBase[]> {
    const asignados = (await this.repositorio.asignaciones(trx, [usuarioId])).get(usuarioId) ?? [];
    if (esAuditorPuro(asignados.map((r) => r.clave))) return asignados;
    if (asignados.some((r) => r.clave === 'colaborador')) return asignados;
    const base = (await this.repositorio.roles(trx)).find((r) => r.clave === 'colaborador');
    return base ? [...asignados, base] : asignados;
  }

  async tiene(
    trx: Transaccion,
    usuarioId: string,
    modulo: Modulo,
    operacion: Operacion,
  ): Promise<boolean> {
    return (await this.efectivos(trx, usuarioId)).permisos.has(clavePermiso(modulo, operacion));
  }

  async rol(trx: Transaccion, rolId: string): Promise<RolBase | null> {
    return (await this.repositorio.roles(trx)).find((r) => r.id === rolId) ?? null;
  }

  asignaciones(trx: Transaccion): Promise<Map<string, RolBase[]>> {
    return this.repositorio.asignaciones(trx);
  }

  /**
   * Reemplaza los roles del usuario. Añade Colaborador salvo que quede solo con Auditor
   * (HU-008 CA1), protege al último administrador y exige el segundo factor al nuevo (HU-053).
   */
  async asignar(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    rolIds: string[],
  ): Promise<RolBase[]> {
    const existentes = await this.repositorio.roles(trx);
    const elegidos = [...new Set(rolIds)].map((id) => {
      const rol = existentes.find((r) => r.id === id);
      if (!rol) throw new ErrorValidacion('El rol no existe.', 'rolIds');
      return rol;
    });
    const base = existentes.find((r) => r.clave === 'colaborador');
    const soloAuditor = esAuditorPuro(elegidos.map((r) => r.clave));
    if (base && !soloAuditor && !elegidos.includes(base)) elegidos.push(base);

    const seraAdministrador = elegidos.some((r) => r.clave === 'administrador');
    if (!seraAdministrador) await this.protegerUltimoAdministrador(trx, empresaId, usuarioId);

    await this.repositorio.reemplazarRoles(
      trx,
      empresaId,
      usuarioId,
      elegidos.map((r) => r.id),
    );
    await this.cuentas.exigirSegundoFactor(trx, usuarioId, seraAdministrador);
    return elegidos;
  }

  async rolPorClave(trx: Transaccion, clave: RolBase['clave']): Promise<string> {
    const rol = (await this.repositorio.roles(trx)).find((r) => r.clave === clave);
    if (!rol) throw new Error(`Falta el rol predefinido ${clave}`);
    return rol.id;
  }

  /** Identificadores de quienes tienen el rol Administrador empresarial, en cualquier estado. */
  async administradores(trx: Transaccion): Promise<string[]> {
    const asignaciones = await this.repositorio.asignaciones(trx);
    return [...asignaciones]
      .filter(([, roles]) => roles.some((r) => r.clave === 'administrador'))
      .map(([usuarioId]) => usuarioId);
  }

  /**
   * HU-054 CA3, HU-008 CA6 y HU-010 CA6: si el usuario es el único administrador activo, no
   * puede dejar de serlo. El bloqueo impide que dos operaciones simultáneas lo eviten.
   */
  async protegerUltimoAdministrador(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
  ): Promise<void> {
    await this.repositorio.bloquearAdministracion(trx, empresaId);
    const administradores = await this.administradores(trx);
    if (!administradores.includes(usuarioId)) return;
    const estados = await this.cuentas.estados(trx);
    if (estados.get(usuarioId)?.estado !== 'Activo') return;
    const otro = administradores.some(
      (id) => id !== usuarioId && estados.get(id)?.estado === 'Activo',
    );
    if (!otro) {
      throw new Conflicto(
        'ULTIMO_ADMINISTRADOR',
        'La empresa debe conservar al menos un Administrador empresarial activo.',
      );
    }
  }

  /**
   * D-23 sin contar al solicitante: activo, sin bloqueo manual y que no sea Auditor puro. El
   * bloqueo temporal no cambia el estado, así que no afecta.
   */
  async elegibles(trx: Transaccion, usuarioIds: string[]): Promise<Set<string>> {
    const estados = await this.cuentas.estados(trx);
    const asignaciones = await this.repositorio.asignaciones(trx, usuarioIds);
    return new Set(
      usuarioIds.filter(
        (id) =>
          estados.get(id)?.estado === 'Activo' &&
          !esAuditorPuro((asignaciones.get(id) ?? []).map((r) => r.clave)),
      ),
    );
  }

  async esElegible(trx: Transaccion, usuarioId: string): Promise<boolean> {
    return (await this.elegibles(trx, [usuarioId])).has(usuarioId);
  }

  /**
   * Usuarios activos con todos esos permisos sobre toda la empresa. Los roles de otro alcance
   * no cuentan: sirve para avisar de lo que solo ven quienes ven la empresa completa.
   */
  async conPermisoEnEmpresa(
    trx: Transaccion,
    requisitos: readonly (readonly [Modulo, Operacion])[],
  ): Promise<string[]> {
    const estados = await this.cuentas.estados(trx);
    const asignaciones = await this.repositorio.asignaciones(trx);
    return [...asignaciones]
      .filter(([usuarioId, roles]) => {
        if (estados.get(usuarioId)?.estado !== 'Activo') return false;
        const { permisos } = combinar(roles);
        return requisitos.every(([m, o]) => permisos.get(clavePermiso(m, o)) === 'empresa');
      })
      .map(([usuarioId]) => usuarioId);
  }

  /** Usuarios con el rol asignado, en cualquier estado. */
  async usuariosConRol(trx: Transaccion, rolId: string): Promise<string[]> {
    const asignaciones = await this.repositorio.asignaciones(trx);
    return [...asignaciones]
      .filter(([, roles]) => roles.some((r) => r.id === rolId))
      .map(([usuarioId]) => usuarioId);
  }
}
