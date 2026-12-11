/** HU-072: registro de lo que se preguntó a la IA y de lo que respondió, para auditarlo. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { AccesoDenegado, RecursoNoEncontrado } from '../../../shared/errores';
import type { Pagina, ConsultaPaginada } from '../../../shared/paginacion';
import { pagina } from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import {
  type FiltroInteracciones,
  type FuenteRegistrada,
  type Interaccion,
  RepositorioIA,
  type ResultadoInteraccion,
  type TipoInteraccion,
} from './repositorio-ia';

export interface Referencia {
  id: string;
  nombre: string;
}

export interface VistaInteraccion extends Omit<Interaccion, 'usuarioId'> {
  usuario: Referencia;
}

export interface NuevaInteraccion {
  usuarioId: string;
  tipo: TipoInteraccion;
  consulta: string;
  respuesta: string;
  fuentes: FuenteRegistrada[];
  resultado: ResultadoInteraccion;
  proveedor: string;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

/** CA2: solo quien audita la empresa entera consulta el registro. */
const exigirAuditoria = (acceso: ContextoAcceso): void => {
  if (acceso.alcance !== 'empresa') throw new AccesoDenegado('auditoria');
};

@Injectable()
export class InteraccionesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIA,
    private readonly directorio: DirectorioService,
    private readonly auditoria: AuditoriaService,
    private readonly organizacion: ProcesosDeOrganizacion,
  ) {}

  onModuleInit(): void {
    // HU-073 CA1: lo que la persona escribió al asistente es dato personal suyo.
    this.organizacion.alExportarDatos(async (trx, usuarioId) => ({
      titulo: 'Consultas al asistente de IA',
      filas: [
        ['Fecha', 'Tipo', 'Consulta', 'Resultado'],
        ...(await this.repositorio.interaccionesDe(trx, usuarioId, 1000)).map((i) => [
          i.fecha.toISOString(),
          i.tipo,
          i.consulta,
          i.resultado,
        ]),
      ],
    }));
  }

  /** CA1. Dentro de la transacción de la operación: o quedan la respuesta y su registro, o ninguno. */
  async registrar(
    trx: Transaccion,
    empresaId: string,
    datos: NuevaInteraccion,
    origen: OrigenPeticion,
  ): Promise<string> {
    const id = randomUUID();
    await this.repositorio.insertarInteraccion(trx, empresaId, {
      ...datos,
      id,
      fecha: this.reloj.ahora(),
      correlacionId: origen.correlacionId,
    });
    await this.auditoria.registrar(
      trx,
      empresaId,
      {
        usuarioId: datos.usuarioId,
        accion: datos.tipo === 'resumen' ? 'ia.resumen' : 'ia.consulta',
        entidad: 'interaccion_ia',
        entidadId: id,
        resultado: datos.resultado === 'error' ? 'fallo' : 'exito',
        // Ni la pregunta ni la respuesta: viven en el registro de interacciones.
        detalle: {
          resultado: datos.resultado,
          proveedor: datos.proveedor,
          modelo: datos.modelo,
          tokensEntrada: datos.tokensEntrada,
          tokensSalida: datos.tokensSalida,
          fuentes: datos.fuentes.length,
        },
      },
      origen,
    );
    return id;
  }

  /** Lo que la persona ve de su propio uso. */
  propias(acceso: ContextoAcceso, limite = 20): Promise<VistaInteraccion[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const filas = await this.repositorio.interaccionesDe(trx, acceso.usuarioId, limite);
      return this.vistas(trx, filas);
    });
  }

  listar(
    acceso: ContextoAcceso,
    filtro: FiltroInteracciones,
    consulta: ConsultaPaginada,
    origen: OrigenPeticion,
  ): Promise<Pagina<VistaInteraccion>> {
    exigirAuditoria(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { elementos, total } = await this.repositorio.listarInteracciones(
        trx,
        filtro,
        consulta,
      );
      await this.consultado(trx, acceso, null, origen);
      return pagina(await this.vistas(trx, elementos), total, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<VistaInteraccion> {
    exigirAuditoria(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const interaccion = await this.repositorio.buscarInteraccion(trx, id);
      if (!interaccion) throw new RecursoNoEncontrado('interaccion_ia', id);
      await this.consultado(trx, acceso, id, origen);
      return (await this.vistas(trx, [interaccion]))[0];
    });
  }

  /** Consultar el registro también queda registrado. */
  private consultado(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string | null,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion: 'ia.registro_consulta',
        entidad: 'interaccion_ia',
        entidadId: id,
        resultado: 'exito',
      },
      origen,
    );
  }

  private async vistas(trx: Transaccion, filas: Interaccion[]): Promise<VistaInteraccion[]> {
    const personas = await this.directorio.integrantes(trx);
    return filas.map(({ usuarioId, ...resto }) => ({
      ...resto,
      usuario: { id: usuarioId, nombre: personas.get(usuarioId)?.nombre ?? '' },
    }));
  }
}
