import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { type ArchivoSubido, tipoDeImagen } from '../../../shared/archivos';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { ConflictoVersion, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { decimal } from '../../../shared/dinero';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import {
  type Calendario,
  calendarioInvalido,
  type Empresa,
  type Feriado,
  esZonaHoraria,
  type Parametros,
  prefijoValido,
  ProcesosDeEmpresa,
  RepositorioEmpresas,
} from '../../empresas';

/** HU-006 CA2. */
export const MAXIMO_LOGO = 1024 * 1024;

/** Sin los de compras se conservan los actuales. */
export type ParametrosRecibidos = Omit<Parametros, 'prefijoOrden' | 'toleranciaOrdenes'> &
  Partial<Pick<Parametros, 'prefijoOrden' | 'toleranciaOrdenes'>>;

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
    recibidos: ParametrosRecibidos,
    origen: OrigenPeticion,
  ): Promise<void> {
    for (const campo of ['prefijoSolicitud', 'prefijoOrden'] as const) {
      const prefijo = recibidos[campo];
      if (prefijo !== undefined && !prefijoValido(prefijo)) {
        throw new ErrorValidacion('El prefijo tiene de 2 a 10 caracteres: solo A-Z y 0-9.', campo);
      }
    }
    const tolerancia =
      recibidos.toleranciaOrdenes === undefined
        ? undefined
        : decimal(recibidos.toleranciaOrdenes, 2);
    if (tolerancia !== undefined && !(Number(tolerancia) >= 0 && Number(tolerancia) <= 100)) {
      throw new ErrorValidacion('La tolerancia va de 0 a 100 por ciento.', 'toleranciaOrdenes');
    }
    if (!esZonaHoraria(recibidos.zonaHoraria)) {
      throw new ErrorValidacion('Use una zona horaria IANA, como America/Lima.', 'zonaHoraria');
    }
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.buscar(trx, acceso.empresaId, true);
      const parametros: Parametros = {
        ...recibidos,
        prefijoOrden: recibidos.prefijoOrden ?? actual.prefijoOrden,
        toleranciaOrdenes: tolerancia ?? actual.toleranciaOrdenes,
      };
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
      // Cambiar la zona horaria cambia qué instantes son días laborables.
      const anterior =
        parametros.zonaHoraria === actual.zonaHoraria
          ? null
          : await this.empresas.calendario(trx, acceso.empresaId);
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
      if (anterior) {
        const nuevo = await this.empresas.calendario(trx, acceso.empresaId);
        await this.procesos.calendarioCambiado(trx, anterior, nuevo);
      }
      const cambios = diferencias<Parametros>(
        actual,
        parametros,
        Object.keys(parametros) as (keyof Parametros)[],
      );
      await this.auditar(trx, acceso, origen, cambios);
    });
  }

  calendario(empresaId: string): Promise<Calendario & { version: number }> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const { version } = await this.buscar(trx, empresaId);
      return { ...(await this.empresas.calendario(trx, empresaId)), version };
    });
  }

  /** HU-078: los plazos ya vencidos no cambian; los pendientes se recalculan. */
  guardarCalendario(
    acceso: ContextoAcceso,
    version: number,
    diasLaborables: number[],
    feriados: Feriado[],
    origen: OrigenPeticion,
  ): Promise<void> {
    const problema = calendarioInvalido(diasLaborables, feriados);
    if (problema) throw new ErrorValidacion(problema.mensaje, problema.campo);
    const dias = [...diasLaborables].sort((a, b) => a - b);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.buscar(trx, acceso.empresaId, true);
      const anterior = await this.empresas.calendario(trx, acceso.empresaId);
      const resultado = await this.empresas.actualizar(
        trx,
        acceso.empresaId,
        version,
        { diasLaborables: dias },
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (resultado !== 'ok') throw new ConflictoVersion();
      await this.empresas.reemplazarFeriados(trx, acceso.empresaId, feriados);
      const nuevo = await this.empresas.calendario(trx, acceso.empresaId);
      await this.procesos.calendarioCambiado(trx, anterior, nuevo);

      const resumen = (c: Calendario) => ({
        diasLaborables: c.diasLaborables,
        feriados: c.feriados.map((f) => `${f.fecha} ${f.nombre}`),
      });
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'empresa.calendario',
          entidad: 'empresa',
          entidadId: acceso.empresaId,
          resultado: 'exito',
          cambios: diferencias(resumen(anterior), resumen(nuevo), ['diasLaborables', 'feriados']),
        },
        origen,
      );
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
        await this.auditar(trx, acceso, origen, [
          { campo: 'logo', antes: actual.logoTipo, despues: tipo },
        ]);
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
    cambios: Cambio[],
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
        cambios,
      },
      origen,
    );
  }
}
