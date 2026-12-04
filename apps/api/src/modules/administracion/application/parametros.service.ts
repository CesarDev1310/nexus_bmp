import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { type ArchivoSubido, tipoDeImagen } from '../../../shared/archivos';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { ConflictoVersion, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { AuditoriaService, type Detalle } from '../../auditoria';
import {
  type Empresa,
  esZonaHoraria,
  type Parametros,
  prefijoValido,
  ProcesosDeEmpresa,
  RepositorioEmpresas,
} from '../../empresas';

/** HU-006 CA2. */
export const MAXIMO_LOGO = 1024 * 1024;

/** Parámetros que edita la propia empresa. */
@Injectable()
export class ParametrosService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeEmpresa,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  empresa(empresaId: string): Promise<Empresa> {
    return this.db.enEmpresa(empresaId, (trx) => this.buscar(trx, empresaId));
  }

  actualizar(
    acceso: ContextoAcceso,
    version: number,
    parametros: Parametros,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (!prefijoValido(parametros.prefijoSolicitud)) {
      throw new ErrorValidacion(
        'El prefijo tiene de 2 a 10 caracteres: solo A-Z y 0-9.',
        'prefijoSolicitud',
      );
    }
    if (!esZonaHoraria(parametros.zonaHoraria)) {
      throw new ErrorValidacion('Use una zona horaria IANA, como America/Lima.', 'zonaHoraria');
    }
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.buscar(trx, acceso.empresaId, true);
      const respaldo = parametros.aprobadorRespaldoId;
      if (
        respaldo &&
        respaldo !== actual.aprobadorRespaldoId &&
        !(await this.accesos.esElegible(trx, respaldo))
      ) {
        throw new ErrorValidacion(
          'El aprobador de respaldo debe ser un usuario activo que no sea solo Auditor.',
          'aprobadorRespaldoId',
        );
      }
      const resultado = await this.empresas.actualizar(
        trx,
        acceso.empresaId,
        version,
        parametros,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado !== 'ok') throw new ConflictoVersion();
      if (respaldo !== actual.aprobadorRespaldoId) await this.procesos.respaldoCambiado(trx);
      const cambios = (Object.keys(parametros) as (keyof Parametros)[])
        .filter((campo) => parametros[campo] !== actual[campo])
        .map((campo) => `${campo}: ${actual[campo]} → ${parametros[campo]}`);
      await this.auditar(trx, acceso, origen, { cambios });
    });
  }

  async guardarLogo(
    acceso: ContextoAcceso,
    archivo: ArchivoSubido | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (!archivo) throw new ErrorValidacion('Adjunte la imagen.', 'archivo');
    const tipo = tipoDeImagen(archivo.buffer);
    if (!tipo) throw new ErrorValidacion('El logo debe ser PNG o JPG.', 'archivo');
    if (archivo.buffer.length > MAXIMO_LOGO) {
      throw new ErrorValidacion('El logo admite hasta 1 MB.', 'archivo');
    }

    const clave = claveTenant(acceso.empresaId, 'logo', randomUUID());
    await this.almacen.guardar(clave, archivo.buffer, tipo);
    let anterior: string | null;
    try {
      anterior = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
        const actual = await this.buscar(trx, acceso.empresaId, true);
        await this.empresas.actualizar(
          trx,
          acceso.empresaId,
          actual.version,
          { logoClave: clave, logoTipo: tipo },
          acceso.usuarioId,
          this.reloj.ahora(),
        );
        await this.auditar(trx, acceso, origen, { cambios: ['logo'] });
        return actual.logoClave;
      });
    } catch (error) {
      // Sin archivos huérfanos.
      await this.almacen.eliminar(clave);
      throw error;
    }
    if (anterior) await this.almacen.eliminar(anterior);
  }

  async logo(empresaId: string): Promise<{ contenido: Readable; tipo: string }> {
    const empresa = await this.empresa(empresaId);
    if (!empresa.logoClave || !empresa.logoTipo) throw new RecursoNoEncontrado('logo');
    return { contenido: await this.almacen.leer(empresa.logoClave), tipo: empresa.logoTipo };
  }

  private async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id, bloquear);
    if (!empresa) throw new RecursoNoEncontrado('empresa', id);
    return empresa;
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion: 'empresa.parametros',
        entidad: 'empresa',
        entidadId: acceso.empresaId,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
