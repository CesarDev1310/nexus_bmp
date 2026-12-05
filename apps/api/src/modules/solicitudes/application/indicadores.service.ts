/** HU-043: indicadores de aprobación según el alcance de reportes de cada persona. */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import {
  agrupar,
  aprobadoresDe,
  type EtapaMedida,
  indicador,
  type Indicador,
} from '../domain/indicadores';
import { RepositorioSolicitudes, RepositorioTipos } from './repositorios';

export interface CriteriosIndicador {
  /** Días `AAAA-MM-DD` de inicio de la etapa, en la zona de la empresa. */
  desde?: string;
  hasta?: string;
  areaId?: string;
  tipoId?: string;
}

export interface Fila extends Indicador {
  id: string | null;
  nombre: string;
}

export interface Indicadores {
  actualizado: Date;
  total: Indicador;
  porTipo: Fila[];
  porArea: Fila[];
  porAprobador: Fila[];
}

@Injectable()
export class IndicadoresService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly empresas: RepositorioEmpresas,
    private readonly directorio: DirectorioService,
  ) {}

  /** Las etapas que entran en los indicadores de esta persona. */
  async etapas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    criterios: CriteriosIndicador,
  ): Promise<EtapaMedida[]> {
    const empresa = await this.empresas.detalle(trx, acceso.empresaId);
    const toda = acceso.efectivos.permisos.get('reportes.consultar') === 'empresa';
    return this.repositorio.etapasMedibles(trx, {
      ...criterios,
      zonaHoraria: empresa?.zonaHoraria ?? 'UTC',
      areas: toda ? null : await this.directorio.areasVisibles(trx, acceso.usuarioId),
    });
  }

  consultar(acceso: ContextoAcceso, criterios: CriteriosIndicador): Promise<Indicadores> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const etapas = await this.etapas(trx, acceso, criterios);
      const ahora = this.reloj.ahora();
      const personas = await this.directorio.integrantes(trx);
      const areas = await this.directorio.nombresDeAreas(trx);
      const tipos = new Map((await this.tipos.listar(trx)).map((t) => [t.id, t.nombre]));
      const nombrar = (
        grupos: ReturnType<typeof agrupar>,
        nombre: (id: string | null) => string,
      ): Fila[] =>
        grupos
          .map((g) => ({ id: g.id, nombre: nombre(g.id), ...g.indicador }))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

      return {
        actualizado: ahora,
        total: indicador(etapas, ahora),
        porTipo: nombrar(
          agrupar(etapas, (e) => [e.tipoId], ahora),
          (id) => tipos.get(id ?? '') ?? '',
        ),
        porArea: nombrar(
          agrupar(etapas, (e) => [e.areaId], ahora),
          (id) => (id ? (areas.get(id) ?? '') : 'Sin área'),
        ),
        porAprobador: nombrar(
          agrupar(etapas, aprobadoresDe, ahora),
          (id) => personas.get(id ?? '')?.nombre ?? '',
        ),
      };
    });
  }
}
