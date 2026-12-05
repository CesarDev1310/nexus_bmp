/** HU-023: catálogo de proveedores. */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { cifrarSecreto } from '../../../shared/cifrado';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { idempotente } from '../../../shared/idempotencia';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso, Operacion } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import {
  cuentaLimpia,
  type DatosProveedor,
  type Proveedor,
  proveedorInvalido,
} from '../domain/proveedor';
import {
  type CuentaGuardada,
  type FiltroProveedores,
  RepositorioProveedores,
} from './repositorios';

export type VistaProveedor = Omit<Proveedor, 'cuentaFinal'> & { cuenta: string | null };

/** `cuenta` sin indicar conserva la actual; vacía la quita. */
export type ProveedorRecibido = DatosProveedor & { cuenta?: string };

const CAMPOS = [
  'razonSocial',
  'identificador',
  'pais',
  'rubro',
  'contactoNombre',
  'contactoCorreo',
  'contactoTelefono',
  'condicionesPago',
  'activo',
] as const;

const enmascarada = (final: string | null): string | null => (final ? `••••${final}` : null);

const identificadorEnUso = () =>
  new Conflicto(
    'IDENTIFICADOR_EN_USO',
    'Ya existe un proveedor con ese identificador en ese país.',
    'identificador',
  );

/** Mantener proveedores exige el permiso de compras sobre toda la empresa. */
export function gestionaCompras(acceso: ContextoAcceso, operacion: Operacion): boolean {
  return acceso.efectivos.permisos.get(`compras.${operacion}`) === 'empresa';
}

@Injectable()
export class ProveedoresService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioProveedores,
    private readonly auditoria: AuditoriaService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroProveedores,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaProveedor>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { proveedores, total } = await this.repositorio.listar(
        trx,
        filtro,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(
        proveedores.map((p) => this.vista(p)),
        total,
        consulta,
      );
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<VistaProveedor> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) =>
      this.vista(await this.existente(trx, id)),
    );
  }

  crear(
    acceso: ContextoAcceso,
    { cuenta, ...datos }: ProveedorRecibido,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigir(acceso, 'crear');
    this.validar(datos);
    const guardada = this.guardar(cuenta ?? '');
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['proveedor', ...CAMPOS.map((c) => datos[c]), guardada.final],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const id = randomUUID();
        const insertado = await this.repositorio.insertar(
          trx,
          empresaId,
          id,
          datos,
          guardada,
          usuarioId,
          ahora,
        );
        if (!insertado) throw identificadorEnUso();
        await this.auditar(trx, acceso, 'proveedor.creacion', id, origen);
        return id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    { cuenta, ...datos }: ProveedorRecibido,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigir(acceso, 'editar');
    this.validar(datos);
    const nueva = cuenta === undefined ? undefined : this.guardar(cuenta);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.existente(trx, id);
      const resultado = await this.repositorio.actualizar(
        trx,
        id,
        version,
        datos,
        nueva,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado === 'version') throw new ConflictoVersion();
      if (resultado === 'duplicado') throw identificadorEnUso();
      const cambios = diferencias<DatosProveedor>(actual, datos, CAMPOS);
      // La auditoría nunca recibe la cuenta, ni siquiera cifrada.
      if (nueva) {
        cambios.push({
          campo: 'cuenta',
          antes: enmascarada(actual.cuentaFinal),
          despues: enmascarada(nueva.final),
        });
      }
      await this.auditar(trx, acceso, 'proveedor.modificacion', id, origen, cambios);
    });
  }

  private vista({ cuentaFinal, ...proveedor }: Proveedor): VistaProveedor {
    return { ...proveedor, cuenta: enmascarada(cuentaFinal) };
  }

  private validar(datos: DatosProveedor): void {
    const invalido = proveedorInvalido(datos);
    if (invalido) throw new ErrorValidacion(invalido.mensaje, invalido.campo);
  }

  private guardar(cuenta: string): CuentaGuardada {
    if (!cuenta.trim()) return { cifrada: null, final: null };
    const limpia = cuentaLimpia(cuenta);
    if (!limpia) {
      throw new ErrorValidacion('La cuenta tiene de 6 a 34 letras o dígitos.', 'cuenta');
    }
    return {
      cifrada: cifrarSecreto(Buffer.from(limpia), this.configuracion.claveCifrado),
      final: limpia.slice(-4),
    };
  }

  private exigir(acceso: ContextoAcceso, operacion: Operacion): void {
    if (!gestionaCompras(acceso, operacion)) throw new AccesoDenegado('proveedor');
  }

  private async existente(trx: Transaccion, id: string): Promise<Proveedor> {
    const proveedor = await this.repositorio.buscar(trx, id);
    if (!proveedor) throw new RecursoNoEncontrado('proveedor', id);
    return proveedor;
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
        entidad: 'proveedor',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
