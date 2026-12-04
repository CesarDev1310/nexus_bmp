import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantDb } from '../../../shared/base-de-datos';
import { AccesoDenegado, NoAutenticado } from '../../../shared/errores';
import type { Peticion } from '../../../shared/peticion';
import { type Modulo, RepositorioEmpresas } from '../../empresas';
import { AccesosService } from '../application/accesos.service';
import type { ContextoAcceso } from '../application/contexto';
import { clavePermiso, type Operacion } from '../domain/permisos';

const REQUISITO = 'requisitoDeAcceso';

interface Requisito {
  modulo: Modulo | null;
  operacion: Operacion | null;
}

/** Exige el módulo habilitado y el permiso de rol (D-09: 403). */
export const Requiere = (modulo: Modulo, operacion: Operacion) =>
  SetMetadata(REQUISITO, { modulo, operacion } satisfies Requisito);

/**
 * Exige solo el módulo habilitado; el servicio autoriza registro por registro. Sirve para quien
 * accede por estar asignado como aprobador (D-23).
 */
export const RequiereModulo = (modulo: Modulo) =>
  SetMetadata(REQUISITO, { modulo, operacion: null } satisfies Requisito);

/** Carga el contexto de acceso sin exigir módulo ni permiso. */
export const ConAcceso = () =>
  SetMetadata(REQUISITO, { modulo: null, operacion: null } satisfies Requisito);

type PeticionConAcceso = Peticion & { acceso?: ContextoAcceso };

export const Acceso = createParamDecorator(
  (_: unknown, contexto: ExecutionContext): ContextoAcceso => {
    const { acceso } = contexto.switchToHttp().getRequest<PeticionConAcceso>();
    if (!acceso) throw new NoAutenticado();
    return acceso;
  },
);

@Injectable()
export class AccesoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: TenantDb,
    private readonly empresas: RepositorioEmpresas,
    private readonly accesos: AccesosService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const requisito = this.reflector.getAllAndOverride<Requisito | undefined>(REQUISITO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!requisito) return true;

    const peticion = contexto.switchToHttp().getRequest<PeticionConAcceso>();
    const sesion = peticion.sesion;
    if (!sesion?.empresaId) throw new NoAutenticado();
    const { usuarioId, empresaId } = sesion;
    const { modulo, operacion } = requisito;

    peticion.acceso = await this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresas.detalle(trx, empresaId);
      if (!empresa) throw new NoAutenticado();
      if (modulo && !empresa.modulos.includes(modulo)) throw new AccesoDenegado(modulo);
      const efectivos = await this.accesos.efectivos(trx, usuarioId);
      let alcance: ContextoAcceso['alcance'] = null;
      if (modulo && operacion) {
        alcance = efectivos.permisos.get(clavePermiso(modulo, operacion)) ?? null;
        if (!alcance) throw new AccesoDenegado(modulo);
      }
      return { usuarioId, empresaId, alcance, efectivos, modulos: empresa.modulos };
    });
    return true;
  }
}
