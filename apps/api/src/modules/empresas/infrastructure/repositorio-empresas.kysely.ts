import { Injectable } from '@nestjs/common';
import { type Generated, type Selectable, sql } from 'kysely';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { type ConsultaPaginada, desplazamiento, patronBusqueda } from '../../../shared/paginacion';
import {
  type CambiosEmpresa,
  type EmpresaRegistrada,
  RepositorioEmpresas,
} from '../application/repositorio-empresas';
import type { Calendario, Feriado } from '../domain/calendario';
import type {
  DatosEmpresa,
  Empresa,
  EstadoEmpresa,
  Modulo,
  ResumenEmpresa,
} from '../domain/empresa';

interface TablaEmpresa {
  id: string;
  razon_social: string;
  nombre_comercial: string;
  identificador_tributario: string;
  pais: string;
  direccion: string;
  moneda: string;
  zona_horaria: string;
  correo_contacto: string;
  telefono_contacto: string;
  estado: EstadoEmpresa;
  pausada_desde: Date | null;
  modulos: Generated<Modulo[]>;
  formato_fecha: Generated<string>;
  idioma: Generated<string>;
  prefijo_solicitud: Generated<string>;
  prefijo_orden: Generated<string>;
  tolerancia_ordenes: Generated<string>;
  aprobador_respaldo_id: string | null;
  logo_clave: string | null;
  logo_tipo: string | null;
  creado_por: string | null;
  fecha_creacion: Generated<Date>;
  modificado_por: string | null;
  fecha_modificacion: Date | null;
  version: Generated<number>;
  contacto_cambiado_en: Generated<Date | null>;
  desactivada_en: Generated<Date | null>;
  depurada_en: Generated<Date | null>;
  dias_laborables: Generated<number[]>;
}

interface Tablas {
  empresa: TablaEmpresa;
  feriado: { empresa_id: string; fecha: string; nombre: string };
}

const COLUMNAS: Record<keyof CambiosEmpresa, keyof TablaEmpresa> = {
  razonSocial: 'razon_social',
  nombreComercial: 'nombre_comercial',
  identificadorTributario: 'identificador_tributario',
  pais: 'pais',
  direccion: 'direccion',
  moneda: 'moneda',
  zonaHoraria: 'zona_horaria',
  correoContacto: 'correo_contacto',
  telefonoContacto: 'telefono_contacto',
  estado: 'estado',
  pausadaDesde: 'pausada_desde',
  modulos: 'modulos',
  formatoFecha: 'formato_fecha',
  idioma: 'idioma',
  prefijoSolicitud: 'prefijo_solicitud',
  prefijoOrden: 'prefijo_orden',
  toleranciaOrdenes: 'tolerancia_ordenes',
  aprobadorRespaldoId: 'aprobador_respaldo_id',
  logoClave: 'logo_clave',
  logoTipo: 'logo_tipo',
  contactoCambiadoEn: 'contacto_cambiado_en',
  desactivadaEn: 'desactivada_en',
  diasLaborables: 'dias_laborables',
};

function aEmpresa(fila: Selectable<TablaEmpresa>): Empresa {
  return {
    id: fila.id,
    razonSocial: fila.razon_social,
    nombreComercial: fila.nombre_comercial,
    identificadorTributario: fila.identificador_tributario,
    pais: fila.pais.trim(),
    direccion: fila.direccion,
    moneda: fila.moneda.trim(),
    zonaHoraria: fila.zona_horaria,
    correoContacto: fila.correo_contacto,
    telefonoContacto: fila.telefono_contacto,
    estado: fila.estado,
    pausadaDesde: fila.pausada_desde,
    modulos: fila.modulos,
    formatoFecha: fila.formato_fecha,
    idioma: fila.idioma,
    prefijoSolicitud: fila.prefijo_solicitud,
    prefijoOrden: fila.prefijo_orden,
    toleranciaOrdenes: fila.tolerancia_ordenes,
    aprobadorRespaldoId: fila.aprobador_respaldo_id,
    logoClave: fila.logo_clave,
    logoTipo: fila.logo_tipo,
    fechaCreacion: fila.fecha_creacion,
    version: fila.version,
    contactoCambiadoEn: fila.contacto_cambiado_en,
    desactivadaEn: fila.desactivada_en,
    depuradaEn: fila.depurada_en,
  };
}

const esDuplicado = (error: unknown): boolean => (error as { code?: string }).code === '23505';

@Injectable()
export class RepositorioEmpresasKysely extends RepositorioEmpresas {
  async buscar(trx: Transaccion, empresaId: string): Promise<ResumenEmpresa | null> {
    const fila = await tablas<Tablas>(trx)
      .selectFrom('empresa')
      .select(['id', 'nombre_comercial', 'estado'])
      .where('id', '=', empresaId)
      .executeTakeFirst();
    return fila
      ? { id: fila.id, nombreComercial: fila.nombre_comercial, estado: fila.estado }
      : null;
  }

  async detalle(trx: Transaccion, empresaId: string, bloquear = false): Promise<Empresa | null> {
    const consulta = tablas<Tablas>(trx)
      .selectFrom('empresa')
      .selectAll()
      .where('id', '=', empresaId);
    const fila = await (bloquear ? consulta.forNoKeyUpdate() : consulta).executeTakeFirst();
    return fila ? aEmpresa(fila) : null;
  }

  async calendario(trx: Transaccion, empresaId: string): Promise<Calendario> {
    const empresa = await tablas<Tablas>(trx)
      .selectFrom('empresa')
      .select(['dias_laborables', 'zona_horaria'])
      .where('id', '=', empresaId)
      .executeTakeFirstOrThrow();
    const feriados = await tablas<Tablas>(trx)
      .selectFrom('feriado')
      .select([sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'), 'nombre'])
      .where('empresa_id', '=', empresaId)
      .orderBy('fecha')
      .execute();
    return {
      diasLaborables: empresa.dias_laborables,
      zonaHoraria: empresa.zona_horaria,
      feriados,
    };
  }

  async reemplazarFeriados(
    trx: Transaccion,
    empresaId: string,
    feriados: Feriado[],
  ): Promise<void> {
    await tablas<Tablas>(trx).deleteFrom('feriado').where('empresa_id', '=', empresaId).execute();
    if (feriados.length === 0) return;
    await tablas<Tablas>(trx)
      .insertInto('feriado')
      .values(feriados.map((f) => ({ empresa_id: empresaId, fecha: f.fecha, nombre: f.nombre })))
      .execute();
  }

  ids(trx: Transaccion): Promise<EmpresaRegistrada[]> {
    return tablas<Tablas>(trx)
      .selectFrom('empresa')
      .select(['id', 'estado', 'desactivada_en as desactivadaEn', 'depurada_en as depuradaEn'])
      .execute();
  }

  async listar(
    trx: Transaccion,
    consulta: ConsultaPaginada,
  ): Promise<{ elementos: Empresa[]; total: number }> {
    let base = tablas<Tablas>(trx).selectFrom('empresa');
    if (consulta.buscar) {
      const patron = patronBusqueda(consulta.buscar);
      base = base.where((o) =>
        o.or([
          o('razon_social', 'ilike', patron),
          o('nombre_comercial', 'ilike', patron),
          o('identificador_tributario', 'ilike', patron),
        ]),
      );
    }
    const { total } = await base
      .select((o) => o.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    const filas = await base
      .selectAll()
      .orderBy('fecha_creacion', 'desc')
      .orderBy('id')
      .limit(consulta.tamano)
      .offset(desplazamiento(consulta))
      .execute();
    return { elementos: filas.map(aEmpresa), total: Number(total) };
  }

  async crear(
    trx: Transaccion,
    id: string,
    datos: DatosEmpresa,
    actorId: string,
  ): Promise<boolean> {
    const resultado = await tablas<Tablas>(trx)
      .insertInto('empresa')
      .values({
        id,
        razon_social: datos.razonSocial,
        nombre_comercial: datos.nombreComercial,
        identificador_tributario: datos.identificadorTributario,
        pais: datos.pais,
        direccion: datos.direccion,
        moneda: datos.moneda,
        zona_horaria: datos.zonaHoraria,
        correo_contacto: datos.correoContacto,
        telefono_contacto: datos.telefonoContacto,
        estado: 'Activa',
        pausada_desde: null,
        aprobador_respaldo_id: null,
        logo_clave: null,
        logo_tipo: null,
        creado_por: actorId,
        modificado_por: null,
        fecha_modificacion: null,
      })
      .onConflict((o) => o.columns(['pais', 'identificador_tributario']).doNothing())
      .executeTakeFirst();
    return Number(resultado.numInsertedOrUpdatedRows) === 1;
  }

  async actualizar(
    trx: Transaccion,
    empresaId: string,
    version: number,
    cambios: CambiosEmpresa,
    actorId: string,
    ahora: Date,
  ): Promise<'ok' | 'version' | 'duplicado'> {
    const valores = Object.fromEntries(
      Object.entries(cambios)
        .filter(([, valor]) => valor !== undefined)
        .map(([campo, valor]) => [COLUMNAS[campo as keyof CambiosEmpresa], valor as unknown]),
    );
    try {
      const resultado = await tablas<Tablas>(trx)
        .updateTable('empresa')
        .set({
          ...valores,
          modificado_por: actorId,
          fecha_modificacion: ahora,
          version: version + 1,
        })
        .where('id', '=', empresaId)
        .where('version', '=', version)
        .executeTakeFirst();
      return Number(resultado.numUpdatedRows) === 1 ? 'ok' : 'version';
    } catch (error) {
      if (esDuplicado(error)) return 'duplicado';
      throw error;
    }
  }
}
