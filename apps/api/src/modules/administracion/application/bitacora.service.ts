/** HU-047 consulta y exportación de la bitácora; HU-011 actividad de un usuario. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { RecursoNoEncontrado } from '../../../shared/errores';
import type { Celda } from '../../../shared/hojas';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import type { ContextoAcceso } from '../../accesos';
import { AuditoriaService, type FiltroBitacora, type Registrado } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import {
  type Exportable,
  ExportacionesService,
  type Filtro,
  MAXIMO_EXPORTACION,
} from '../../exportaciones';
import { DirectorioService } from '../../organizacion';

export type CriteriosBitacora = Omit<FiltroBitacora, 'zonaHoraria'>;

export interface Entrada extends Registrado {
  usuario: string;
}

const ENCABEZADOS = [
  'Fecha',
  'Usuario',
  'Acción',
  'Entidad',
  'Identificador',
  'Resultado',
  'IP',
  'Detalle',
];

@Injectable()
export class BitacoraService implements Exportable, OnModuleInit {
  readonly origen = 'auditoria';
  readonly hoja = 'Auditoría';
  readonly permiso = { modulo: 'auditoria', operacion: 'exportar' } as const;
  readonly accion = 'auditoria.exportacion';
  readonly entidad = 'auditoria';

  constructor(
    private readonly db: TenantDb,
    private readonly auditoria: AuditoriaService,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  onModuleInit(): void {
    this.exportaciones.registrar(this);
  }

  /** CA2: la propia consulta queda registrada. */
  listar(
    acceso: ContextoAcceso,
    criterios: CriteriosBitacora,
    consulta: ConsultaPaginada,
    origen: OrigenPeticion,
  ): Promise<Pagina<Entrada>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const resultado = await this.pagina(trx, acceso, criterios, consulta);
      await this.registrarConsulta(trx, acceso, 'auditoria', null, criterios, origen);
      return resultado;
    });
  }

  /** HU-011: solo usuarios de la empresa. */
  actividad(
    acceso: ContextoAcceso,
    usuarioId: string,
    criterios: CriteriosBitacora,
    consulta: ConsultaPaginada,
    origen: OrigenPeticion,
  ): Promise<Pagina<Entrada>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      if (!(await this.directorio.integrantes(trx, [usuarioId])).has(usuarioId)) {
        throw new RecursoNoEncontrado('usuario', usuarioId);
      }
      const resultado = await this.pagina(trx, acceso, { ...criterios, usuarioId }, consulta);
      await this.registrarConsulta(trx, acceso, 'usuario', usuarioId, criterios, origen);
      return resultado;
    });
  }

  opciones(acceso: ContextoAcceso) {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const valores = await this.auditoria.valoresRegistrados(trx);
      const usuarios = [...(await this.directorio.integrantes(trx))]
        .map(([id, persona]) => ({ id, nombre: persona.nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      return { ...valores, usuarios };
    });
  }

  async contar(trx: Transaccion, acceso: ContextoAcceso, criterios: Filtro): Promise<number> {
    return this.auditoria.contar(trx, await this.filtro(trx, acceso, criterios));
  }

  async filas(trx: Transaccion, acceso: ContextoAcceso, criterios: Filtro): Promise<Celda[][]> {
    const filtro = await this.filtro(trx, acceso, criterios);
    const eventos = await this.auditoria.consultar(trx, filtro, MAXIMO_EXPORTACION, 0);
    const fecha = new Intl.DateTimeFormat('sv-SE', {
      timeZone: filtro.zonaHoraria,
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    return [
      ENCABEZADOS,
      ...(await this.conNombres(trx, eventos)).map((e) => [
        fecha.format(e.fecha),
        e.usuario,
        e.accion,
        e.entidad,
        e.entidadId,
        e.resultado,
        e.ip,
        e.detalle ? JSON.stringify(e.detalle) : null,
      ]),
    ];
  }

  private async pagina(
    trx: Transaccion,
    acceso: ContextoAcceso,
    criterios: CriteriosBitacora,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Entrada>> {
    const filtro = await this.filtro(trx, acceso, criterios);
    const total = await this.auditoria.contar(trx, filtro);
    const eventos = await this.auditoria.consultar(
      trx,
      filtro,
      consulta.tamano,
      desplazamiento(consulta),
    );
    return pagina(await this.conNombres(trx, eventos), total, consulta);
  }

  private async filtro(
    trx: Transaccion,
    acceso: ContextoAcceso,
    criterios: CriteriosBitacora,
  ): Promise<FiltroBitacora> {
    const empresa = await this.empresas.detalle(trx, acceso.empresaId);
    return { ...criterios, zonaHoraria: empresa?.zonaHoraria ?? 'UTC' };
  }

  private async conNombres(trx: Transaccion, eventos: Registrado[]): Promise<Entrada[]> {
    const personas = await this.directorio.integrantes(trx);
    return eventos.map((evento) => ({
      ...evento,
      usuario: evento.usuarioId
        ? (personas.get(evento.usuarioId)?.nombre ?? 'Plataforma')
        : 'Sistema',
    }));
  }

  private registrarConsulta(
    trx: Transaccion,
    acceso: ContextoAcceso,
    entidad: string,
    entidadId: string | null,
    criterios: CriteriosBitacora,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion: 'auditoria.consulta',
        entidad,
        entidadId,
        resultado: 'exito',
        detalle: { filtro: JSON.stringify(criterios) },
      },
      origen,
    );
  }
}
